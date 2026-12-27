// Build-time endpoint/key obfuscation.
//
// The feed-source modules (crexify, livxow, maxliv, meda, playz,
// source) are overlaid from the private VertexTV-Sources repo in CI
// and stay plain, readable Rust there. This build script rewrites
// only the copies that get compiled: sensitive string literals
// (endpoint URLs/hosts, API keys, AES key/IV byte strings, remote
// config ids, feed file paths) are replaced with indices into an
// encoded table generated into OUT_DIR. The shipped binary therefore
// contains no plain endpoint/key strings for a strings/AI probe to
// lift. `crate::obf` decodes the whole table once on first use and
// caches it, so playback pays no per-request cost.
//
// Updating a source stays exactly as before: edit the plain module
// in the private repo; the next build re-encodes automatically.

use std::env;
use std::fs;
use std::path::PathBuf;

const MODULES: [&str; 6] = ["crexify", "livxow", "maxliv", "meda", "playz", "source"];

// Must match the keystream in src/obf.rs.
const SALT: u32 = 0x9e37_79b9;

fn encode(plain: &[u8], index: usize) -> (u32, Vec<u8>) {
    let mut seed = SALT ^ (index as u32).wrapping_mul(0x85eb_ca6b);
    for &b in plain {
        seed = seed.wrapping_mul(31).wrapping_add(b as u32);
    }
    if seed == 0 {
        seed = 0x2545_f491;
    }
    let mut state = seed;
    let enc = plain
        .iter()
        .enumerate()
        .map(|(pos, &b)| {
            state ^= state << 13;
            state ^= state >> 17;
            state ^= state << 5;
            b ^ (state >> 24) as u8 ^ (pos as u8).wrapping_mul(31)
        })
        .collect();
    (seed, enc)
}

fn sensitive_name(name: &str) -> bool {
    matches!(
        name,
        "API_BASE" | "API_HOST" | "FALLBACK_BASE" | "EMBED_BASE" | "API_KEY" | "KEY" | "IV" | "SUB_A" | "SUB_B"
    ) || name.starts_with("REMOTE_CONFIG_")
        || name.starts_with("KEY_")
        || name.starts_with("IV_")
}

fn sensitive_value(v: &str) -> bool {
    if v.is_empty() {
        return false;
    }
    if let Some(rest) = v.split("://").nth(1) {
        let host = rest.split(['/', ':', '?', '#']).next().unwrap_or("");
        if host.contains('.')
            && !host.starts_with('{')
            && !host.contains("example")
            && host != "127.0.0.1"
        {
            return true;
        }
    }
    // Bare host or package name, optionally with a leading dot.
    let bare = v.strip_prefix('.').unwrap_or(v);
    if bare.contains('.')
        && bare
            .chars()
            .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-' || c == '.')
    {
        let labels: Vec<&str> = bare.split('.').collect();
        let last = labels[labels.len() - 1];
        let file_ext = matches!(
            last,
            "txt" | "json" | "rs" | "js" | "css" | "html" | "m3u8" | "mpd" | "php" | "png"
                | "jpg" | "svg" | "xml" | "toml" | "lock"
        );
        if labels.len() >= 2
            && !file_ext
            && last.len() >= 2
            && last.chars().all(|c| c.is_ascii_alphabetic())
            && labels.iter().all(|l| !l.is_empty())
        {
            return true;
        }
    }
    // Feed file paths (local *_api.txt / *_base.txt overrides excluded).
    if (v.ends_with(".txt") && !v.contains("_api") && !v.contains("_base"))
        || (v.starts_with("/v") && v[2..].starts_with(|c: char| c.is_ascii_digit()))
    {
        return true;
    }
    // Long key-like token.
    if v.len() >= 32
        && v.chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, ':' | '_' | '-'))
        && v.chars().any(|c| c.is_ascii_digit())
        && v.chars().any(|c| c.is_ascii_alphabetic())
    {
        return true;
    }
    false
}

/// Decode a Rust string-literal body (without quotes) to bytes.
/// Returns None on an escape we do not model; caller leaves the
/// literal untouched rather than risk changing behaviour.
fn decode_literal(body: &str) -> Option<Vec<u8>> {
    let bytes = body.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] != b'\\' {
            out.push(bytes[i]);
            i += 1;
            continue;
        }
        i += 1;
        match *bytes.get(i)? {
            b'n' => out.push(b'\n'),
            b't' => out.push(b'\t'),
            b'r' => out.push(b'\r'),
            b'0' => out.push(0),
            b'\\' => out.push(b'\\'),
            b'"' => out.push(b'"'),
            b'\'' => out.push(b'\''),
            b'x' => {
                let hex = body.get(i + 1..i + 3)?;
                out.push(u8::from_str_radix(hex, 16).ok()?);
                i += 2;
            }
            b'u' => {
                if bytes.get(i + 1) != Some(&b'{') {
                    return None;
                }
                let end = body[i + 2..].find('}')? + i + 2;
                let cp = u32::from_str_radix(body[i + 2..end].replace('_', "").as_str(), 16).ok()?;
                let mut buf = [0u8; 4];
                out.extend_from_slice(char::from_u32(cp)?.encode_utf8(&mut buf).as_bytes());
                i = end;
            }
            b'\n' => {
                // Line continuation: skip following whitespace.
                while bytes.get(i + 1).is_some_and(|b| b.is_ascii_whitespace()) {
                    i += 1;
                }
            }
            _ => return None,
        }
        i += 1;
    }
    Some(out)
}

struct Lexer<'a> {
    src: &'a [u8],
    pos: usize,
}

impl<'a> Lexer<'a> {
    fn peek(&self, off: usize) -> u8 {
        self.src.get(self.pos + off).copied().unwrap_or(0)
    }
    fn starts_with(&self, s: &str) -> bool {
        self.src[self.pos..].starts_with(s.as_bytes())
    }
    /// If a string/byte/raw literal starts here, return
    /// (end_pos, is_byte, decoded_bytes).
    fn literal(&self) -> Option<(usize, bool, Vec<u8>)> {
        let mut i = self.pos;
        let mut is_byte = false;
        if self.src[i] == b'b' && matches!(self.peek(1), b'"' | b'r') {
            is_byte = true;
            i += 1;
        }
        if self.src[i] == b'r' && (self.peek(i - self.pos + 1) == b'"' || self.peek(i - self.pos + 1) == b'#') {
            // Raw string r#"..."# / br#"..."#
            let mut j = i + 1;
            let mut hashes = 0;
            while self.src.get(j) == Some(&b'#') {
                hashes += 1;
                j += 1;
            }
            if self.src.get(j) != Some(&b'"') {
                return None;
            }
            let body_start = j + 1;
            let mut k = body_start;
            loop {
                if k >= self.src.len() {
                    return None;
                }
                if self.src[k] == b'"'
                    && (0..hashes).all(|h| self.src.get(k + 1 + h) == Some(&b'#'))
                {
                    return Some((k + 1 + hashes, is_byte, self.src[body_start..k].to_vec()));
                }
                k += 1;
            }
        }
        if self.src[i] != b'"' {
            return None;
        }
        let body_start = i + 1;
        let mut k = body_start;
        while k < self.src.len() {
            match self.src[k] {
                b'\\' => k += 2,
                b'"' => {
                    let body = std::str::from_utf8(&self.src[body_start..k]).ok()?;
                    return Some((k + 1, is_byte, decode_literal(body)?));
                }
                _ => k += 1,
            }
        }
        None
    }
}

fn is_ident_start(b: u8) -> bool {
    b.is_ascii_alphabetic() || b == b'_'
}
fn is_ident(b: u8) -> bool {
    b.is_ascii_alphanumeric() || b == b'_'
}

/// Names of sensitive consts declared in this file.
fn declared_sensitive_consts(src: &str) -> Vec<String> {
    let mut names = Vec::new();
    for (i, _) in src.match_indices("const ") {
        let rest = &src[i + 6..];
        let name: String = rest.chars().take_while(|c| c.is_ascii_alphanumeric() || *c == '_').collect();
        if !name.is_empty() && sensitive_name(&name) && !names.contains(&name) {
            names.push(name);
        }
    }
    names
}

fn transform(src: &str, entries: &mut Vec<Vec<u8>>, module: &str) -> String {
    let consts = declared_sensitive_consts(src);
    let bytes = src.as_bytes();
    let mut lx = Lexer { src: bytes, pos: 0 };
    let mut out = String::with_capacity(src.len());
    let push_entry = |entries: &mut Vec<Vec<u8>>, plain: Vec<u8>| -> usize {
        // Dedupe identical values.
        if let Some(i) = entries.iter().position(|e| *e == plain) {
            return i;
        }
        entries.push(plain);
        entries.len() - 1
    };
    while lx.pos < bytes.len() {
        let b = bytes[lx.pos];
        // Comments: copied verbatim (never reach the binary).
        if lx.starts_with("//") {
            let end = src[lx.pos..].find('\n').map(|e| lx.pos + e).unwrap_or(src.len());
            out.push_str(&src[lx.pos..end]);
            lx.pos = end;
            continue;
        }
        if lx.starts_with("/*") {
            let mut depth = 0usize;
            let mut i = lx.pos;
            while i < bytes.len() {
                if src[i..].starts_with("/*") {
                    depth += 1;
                    i += 2;
                } else if src[i..].starts_with("*/") {
                    depth -= 1;
                    i += 2;
                    if depth == 0 {
                        break;
                    }
                } else {
                    i += 1;
                }
            }
            out.push_str(&src[lx.pos..i]);
            lx.pos = i;
            continue;
        }
        // Char literal vs lifetime.
        if b == b'\'' {
            let rest = &src[lx.pos..];
            let mut chars = rest.char_indices();
            let _ = chars.next();
            if let Some((_, c)) = chars.next() {
                let after = if c == '\\' {
                    chars.next().map(|(i, _)| i + 1)
                } else {
                    Some(1 + c.len_utf8())
                };
                if let Some(off) = after {
                    if rest[off..].starts_with('\'') {
                        out.push_str(&rest[..off + 1]);
                        lx.pos += off + 1;
                        continue;
                    }
                }
            }
            out.push('\'');
            lx.pos += 1;
            continue;
        }
        // String / byte / raw literal.
        if b == b'"' || ((b == b'b' || b == b'r') && lx.literal().is_some()) {
            if let Some((end, is_byte, plain)) = lx.literal() {
                let value = String::from_utf8_lossy(&plain).into_owned();
                let tail = out.trim_end();
                let in_format = ["format!(", "write!(", "writeln!(", "panic!(", "assert!(", "println!(", "eprintln!("]
                    .iter()
                    .any(|m| tail.ends_with(m));
                if sensitive_value(&value) && !(in_format && value.contains('{')) {
                    let idx = push_entry(entries, plain);
                    if in_format {
                        out.push_str(&format!("crate::obf::s({idx}).to_string()"));
                    } else if is_byte {
                        out.push_str(&format!("crate::obf::b({idx})"));
                    } else {
                        out.push_str(&format!("crate::obf::s({idx})"));
                    }
                } else {
                    if sensitive_value(&value) && in_format {
                        println!("cargo:warning=obf: sensitive format literal left plain in {module}.rs");
                    }
                    out.push_str(&src[lx.pos..end]);
                }
                lx.pos = end;
                continue;
            }
        }
        // Identifiers: const declarations + const usages.
        if is_ident_start(b) {
            let start = lx.pos;
            while lx.pos < bytes.len() && is_ident(bytes[lx.pos]) {
                lx.pos += 1;
            }
            let ident = &src[start..lx.pos];
            if ident == "const" {
                // Try: const NAME : &str = "lit"  |  const NAME : &[u8; N] = b"lit"
                let rest = &src[lx.pos..];
                let trimmed = rest.trim_start();
                let name: String = trimmed
                    .chars()
                    .take_while(|c| c.is_ascii_alphanumeric() || *c == '_')
                    .collect();
                if sensitive_name(&name) {
                    if let Some(eq) = trimmed.find('=') {
                        let after_eq = trimmed[eq + 1..].trim_start();
                        let lit_off = src.len() - after_eq.len();
                        let probe = Lexer { src: bytes, pos: lit_off };
                        if let Some((end, is_byte, plain)) = probe.literal() {
                            let idx = push_entry(entries, plain);
                            let ty = if is_byte { "ObfBytes" } else { "ObfStr" };
                            out.push_str(&format!(
                                "const {name}: crate::obf::{ty} = crate::obf::{ty}({idx})"
                            ));
                            lx.pos = end;
                            continue;
                        }
                    }
                }
                out.push_str(ident);
                continue;
            }
            if consts.iter().any(|c| c == ident) {
                let tail = out.trim_end();
                let prev_ok = !tail.ends_with('.')
                    && !tail.ends_with("::")
                    && !tail.ends_with("const")
                    && !tail.ends_with("fn")
                    && !tail.ends_with("struct")
                    && !tail.ends_with("enum")
                    && !tail.ends_with("impl")
                    && !tail.ends_with("let")
                    && !tail.ends_with("mut");
                // Skip struct-literal field position `NAME:`.
                let next = src[lx.pos..].trim_start();
                if prev_ok && !next.starts_with(':') {
                    out.push_str(&format!("(&*{ident})"));
                    continue;
                }
            }
            out.push_str(ident);
            continue;
        }
        // Any other single byte (UTF-8 safe: copy whole char).
        let ch_len = src[lx.pos..].chars().next().map(|c| c.len_utf8()).unwrap_or(1);
        out.push_str(&src[lx.pos..lx.pos + ch_len]);
        lx.pos += ch_len;
    }
    out
}

fn main() {
    let manifest = PathBuf::from(env::var("CARGO_MANIFEST_DIR").expect("CARGO_MANIFEST_DIR"));
    let out_dir = PathBuf::from(env::var("OUT_DIR").expect("OUT_DIR"));
    let mod_dir = out_dir.join("obf_modules");
    fs::create_dir_all(&mod_dir).expect("create obf_modules");

    let mut entries: Vec<Vec<u8>> = Vec::new();
    let mut mods = String::new();
    for module in MODULES {
        let path = manifest.join("src").join(format!("{module}.rs"));
        println!("cargo:rerun-if-changed={}", path.display());
        let src = fs::read_to_string(&path).unwrap_or_else(|e| panic!("read {}: {e}", path.display()));
        let rewritten = format!("#![allow(unused_parens)]\n{}", transform(&src, &mut entries, module));
        let dest = mod_dir.join(format!("{module}.rs"));
        fs::write(&dest, rewritten).expect("write transformed module");
        mods.push_str(&format!("#[path = {:?}] mod {module};\n", dest.to_string_lossy()));
    }
    fs::write(out_dir.join("obf_mods.rs"), mods).expect("write obf_mods.rs");

    let mut table = String::from(
        "// Generated by build.rs: encoded endpoint/key table. Do not edit.\n\
         pub(crate) static OBF_SEEDS: &[u32] = &[",
    );
    let mut encoded = Vec::new();
    for (i, plain) in entries.iter().enumerate() {
        let (seed, enc) = encode(plain, i);
        table.push_str(&format!("{seed},"));
        encoded.push(enc);
    }
    table.push_str("];\npub(crate) static OBF_ENTRIES: &[&[u8]] = &[");
    for enc in &encoded {
        table.push_str("&[");
        for b in enc {
            table.push_str(&format!("{b},"));
        }
        table.push_str("],");
    }
    table.push_str("];\n");
    fs::write(out_dir.join("obf_table.rs"), table).expect("write obf_table.rs");

    tauri_build::build()
}
