//! Runtime side of the build-time endpoint/key obfuscation.
//!
//! `build.rs` rewrites the feed-source modules so sensitive
//! literals become indices into an encoded table (generated into
//! OUT_DIR). This module decodes the whole table once, on first
//! use, and caches it for the life of the process — playback and
//! refresh paths then read plain `&'static str` values with no
//! per-request decode cost. The private source modules stay plain
//! and readable; only the shipped binary is obfuscated.

use std::borrow::Borrow;
use std::fmt;
use std::hash::{Hash, Hasher};
use std::ops::Deref;
use std::sync::OnceLock;

include!(concat!(env!("OUT_DIR"), "/obf_table.rs"));

// Must match the keystream in build.rs.
fn decode(seed: u32, enc: &[u8]) -> Vec<u8> {
    let mut state = seed;
    enc.iter()
        .enumerate()
        .map(|(pos, &b)| {
            state ^= state << 13;
            state ^= state >> 17;
            state ^= state << 5;
            b ^ (state >> 24) as u8 ^ (pos as u8).wrapping_mul(31)
        })
        .collect()
}

fn table() -> &'static [Box<[u8]>] {
    static TABLE: OnceLock<Box<[Box<[u8]>]>> = OnceLock::new();
    TABLE.get_or_init(|| {
        OBF_ENTRIES
            .iter()
            .zip(OBF_SEEDS.iter())
            .map(|(enc, seed)| decode(*seed, enc).into_boxed_slice())
            .collect()
    })
}

/// Decoded bytes for table entry `index` (decoded once, cached).
pub(crate) fn b(index: usize) -> &'static [u8] {
    table().get(index).map(|v| &**v).unwrap_or(&[])
}

/// Decoded string for table entry `index` (decoded once, cached).
pub(crate) fn s(index: usize) -> &'static str {
    std::str::from_utf8(b(index)).unwrap_or("")
}

/// A sensitive `&str` const after build-time rewriting. Derefs to
/// the decoded string so existing call sites keep working.
#[derive(Clone, Copy)]
pub(crate) struct ObfStr(pub usize);

impl Deref for ObfStr {
    type Target = str;
    fn deref(&self) -> &str {
        s(self.0)
    }
}
impl fmt::Display for ObfStr {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(s(self.0))
    }
}
impl fmt::Debug for ObfStr {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str("ObfStr(..)")
    }
}
impl AsRef<str> for ObfStr {
    fn as_ref(&self) -> &str {
        s(self.0)
    }
}
impl AsRef<[u8]> for ObfStr {
    fn as_ref(&self) -> &[u8] {
        b(self.0)
    }
}
impl Borrow<str> for ObfStr {
    fn borrow(&self) -> &str {
        s(self.0)
    }
}
impl PartialEq<str> for ObfStr {
    fn eq(&self, other: &str) -> bool {
        s(self.0) == other
    }
}
impl PartialEq<&str> for ObfStr {
    fn eq(&self, other: &&str) -> bool {
        s(self.0) == *other
    }
}
impl PartialEq<String> for ObfStr {
    fn eq(&self, other: &String) -> bool {
        s(self.0) == other.as_str()
    }
}
impl PartialEq for ObfStr {
    fn eq(&self, other: &Self) -> bool {
        s(self.0) == s(other.0)
    }
}
impl Eq for ObfStr {}
impl Hash for ObfStr {
    fn hash<H: Hasher>(&self, state: &mut H) {
        s(self.0).hash(state);
    }
}
impl serde::Serialize for ObfStr {
    fn serialize<S: serde::Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        serializer.serialize_str(s(self.0))
    }
}

/// A sensitive `&[u8; N]` const (AES key/IV, substitution table)
/// after build-time rewriting. Derefs to the decoded bytes.
#[derive(Clone, Copy)]
pub(crate) struct ObfBytes(pub usize);

impl Deref for ObfBytes {
    type Target = [u8];
    fn deref(&self) -> &[u8] {
        b(self.0)
    }
}
impl fmt::Debug for ObfBytes {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str("ObfBytes(..)")
    }
}
impl AsRef<[u8]> for ObfBytes {
    fn as_ref(&self) -> &[u8] {
        b(self.0)
    }
}
impl PartialEq<[u8]> for ObfBytes {
    fn eq(&self, other: &[u8]) -> bool {
        b(self.0) == other
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn table_decodes_once_and_is_stable() {
        for i in 0..OBF_ENTRIES.len() {
            assert_eq!(b(i), b(i));
            assert!(std::str::from_utf8(b(i)).is_ok() || !b(i).is_empty());
        }
        assert_eq!(s(usize::MAX), "");
        assert!(b(usize::MAX).is_empty());
    }

    #[test]
    fn encoded_entries_are_not_plain() {
        // No encoded entry may contain its own decoded text.
        for (i, enc) in OBF_ENTRIES.iter().enumerate() {
            let plain = b(i);
            if plain.len() >= 6 {
                assert!(
                    !enc.windows(plain.len()).any(|w| w == plain),
                    "entry {i} leaked plain bytes"
                );
            }
        }
    }
}
