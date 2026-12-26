package tv.vertex.desktop

import android.Manifest
import android.app.PendingIntent
import android.app.PictureInPictureParams
import android.app.RemoteAction
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.ActivityInfo
import android.content.pm.PackageManager
import android.graphics.drawable.Icon
import android.os.Build
import android.net.Uri
import android.provider.Settings
import androidx.core.content.FileProvider
import java.io.File
import android.util.Rational
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Rect
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.view.PixelCopy
import android.webkit.JavascriptInterface
import android.view.View
import android.view.ViewGroup
import android.webkit.WebView
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.Toast
import androidx.activity.OnBackPressedCallback
import androidx.activity.enableEdgeToEdge
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat

class MainActivity : TauriActivity() {
  // Notification tap that cold-starts the app: the renderer is
  // not booted yet, so the event id waits here until JS pulls
  // it via consumeScoreEvent() after defining its handler.
  @Volatile private var pendingScoreEventId = 0L

  // Cold launch vs minimize-restore (Shihab 2026-12-24: fresh
  // open landed on Scores, not Home). savedInstanceState == null
  // means a brand-new task: icon tap after close/swipe-away, or
  // first open after install/update — that must always start on
  // Home. Non-null means Android recreated the activity after
  // killing the process while the task sat in recents (a real
  // minimize), so JS may restore the recent page. A warm resume
  // never reloads the page at all, so it is unaffected either way.
  @Volatile private var coldLaunch = true

  override fun onCreate(savedInstanceState: Bundle?) {
    coldLaunch = savedInstanceState == null
    enableEdgeToEdge()
    pendingScoreEventId =
      intent?.getLongExtra(ScoreNotifyService.EXTRA_SCORE_EVENT_ID, 0) ?: 0
    super.onCreate(savedInstanceState)
    val filter = IntentFilter().apply {
      addAction(ACTION_PIP_TOGGLE)
    }
    if (Build.VERSION.SDK_INT >= 33) {
      registerReceiver(pipReceiver, filter, Context.RECEIVER_NOT_EXPORTED)
    } else {
      registerReceiver(pipReceiver, filter)
    }
  }

  override fun onDestroy() {
    try { unregisterReceiver(pipReceiver) } catch (_: Exception) {}
    super.onDestroy()
  }

  /**
   * Player fullscreen bridge: screen.orientation.lock() rejects in
   * the Tauri WebView, so the renderer asks the activity to rotate
   * (same mechanism as Himitsu). Enter = sensor-landscape +
   * immersive system bars; exit = back to portrait (the manifest
   * default for the rest of the app) + bars restored.
   *
   * JS: window.VertexNative?.setPlayerFullscreen(true|false)
   */
  inner class PlayerFullscreenBridge {
    /** Favourite team/player notifications: JS syncs follows. */
    @JavascriptInterface
    fun syncScoreFollows(json: String) {
      ScoreFollowStore.save(this@MainActivity, json)
      ScoreNotifyService.sync(this@MainActivity)
    }

    /** True on a fresh task launch: JS must boot on Home. */
    @JavascriptInterface
    fun isColdLaunch(): Boolean = coldLaunch

    /** Cold-start notification tap: JS pulls the pending id once. */
    @JavascriptInterface
    fun consumeScoreEvent(): Long {
      val id = pendingScoreEventId
      pendingScoreEventId = 0
      return id
    }

    /**
     * In-app update install: Rust downloaded + verified the APK
     * into app-data/updates. Open the system package installer
     * via FileProvider; first send the user to the unknown-apps
     * permission screen when Android requires it.
     * Returns "ok" | "permission" | "error".
     */
    @JavascriptInterface
    fun installApk(path: String): String {
      return try {
        val src = File(path).canonicalFile
        if (!src.isFile || !src.name.endsWith(".apk") || src.length() <= 0L) {
          return "error:missing"
        }
        if (Build.VERSION.SDK_INT >= 26 && !packageManager.canRequestPackageInstalls()) {
          runOnUiThread {
            try {
              startActivity(Intent(
                Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                Uri.parse("package:$packageName")))
            } catch (_: Exception) {}
          }
          return "permission"
        }
        // Rust downloads into Tauri's app-data dir, which is NOT
        // under filesDir/cacheDir on Android, so the FileProvider
        // roots rejected it and the installer never opened.
        // Stage a copy in cacheDir/updates (a configured
        // cache-path root) and hand that to the installer.
        val dir = File(cacheDir, "updates")
        if (!dir.exists()) dir.mkdirs()
        val staged = File(dir, src.name)
        if (src.canonicalPath != staged.canonicalPath) {
          src.inputStream().use { input ->
            staged.outputStream().use { output -> input.copyTo(output) }
          }
        }
        if (!staged.isFile || staged.length() != src.length()) {
          return "error:stage"
        }
        val uri = FileProvider.getUriForFile(
          this@MainActivity, "$packageName.fileprovider", staged)
        val intent = Intent(Intent.ACTION_VIEW).apply {
          setDataAndType(uri, "application/vnd.android.package-archive")
          addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
          addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        startActivity(intent)
        "ok"
      } catch (e: Exception) {
        "error:" + e.javaClass.simpleName
      }
    }
    @JavascriptInterface
    fun requestNotificationPermission() {
      runOnUiThread {
        if (Build.VERSION.SDK_INT >= 33
          && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)
            != PackageManager.PERMISSION_GRANTED
        ) {
          requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), 4712)
        }
      }
    }

    /** JS player state for PiP: open (portrait or fullscreen,
     *  not mini) + playing. Drives minimize-to-PiP and the
     *  pause/play action icon. */
    @JavascriptInterface
    fun setPipState(active: Boolean, playing: Boolean,
                    left: Int, top: Int, right: Int, bottom: Int,
                    videoWidth: Int, videoHeight: Int) {
      // Clamp the hint inside the window: an off-window source
      // rect is rejected by Android and broke the shrink size.
      val w = window.decorView.width
      val h = window.decorView.height
      val rect = if (right > left && bottom > top && w > 0 && h > 0) {
        val r = Rect(
          left.coerceIn(0, w), top.coerceIn(0, h),
          right.coerceIn(0, w), bottom.coerceIn(0, h))
        if (r.width() >= 48 && r.height() >= 27) r else null
      } else null
      // While IN PiP, only the pause icon may change params.
      // Rect/aspect updates there fed the PiP window's own size
      // back into itself on every resize (wrong size, lag,
      // crash — Shihab 2026-12-26).
      val inPip = Build.VERSION.SDK_INT >= 26 && isInPictureInPictureMode
      val changed = pipActive != active || pipPlaying != playing ||
        (!inPip && rect != null && rect != pipSourceRect) ||
        (!inPip && videoWidth > 0 && videoHeight > 0 &&
          (videoWidth != pipVideoWidth || videoHeight != pipVideoHeight))
      pipActive = active
      pipPlaying = playing
      if (!inPip && rect != null) pipSourceRect = rect
      if (!inPip && videoWidth > 0 && videoHeight > 0) {
        pipVideoWidth = videoWidth
        pipVideoHeight = videoHeight
      }
      if (changed && Build.VERSION.SDK_INT >= 26) {
        runOnUiThread {
          try { setPictureInPictureParams(pipParams()) } catch (_: Exception) {}
        }
      }
    }

    /** Portrait back -> PiP. False = no PiP here, JS falls back
     *  to the normal back ladder. */
    @JavascriptInterface
    fun enterPip(): Boolean {
      if (!pipSupported() || !pipActive) return false
      runOnUiThread { enterPipNow() }
      return true
    }

    @JavascriptInterface
    fun setPlayerFullscreen(enabled: Boolean) {
      runOnUiThread {
        val controller =
          WindowCompat.getInsetsController(window, window.decorView)
        if (enabled) {
          requestedOrientation =
            ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
          controller.systemBarsBehavior =
            WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
          controller.hide(WindowInsetsCompat.Type.systemBars())
        } else {
          controller.show(WindowInsetsCompat.Type.systemBars())
          requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_PORTRAIT
        }
      }
    }
  }

  /* ---- Native PiP, YouTube style (Shihab 2026-12-24) ----
     Minimize from portrait, fullscreen or the in-app mini
     shrinks the match to the system PiP window; portrait back
     goes Home + mini instead (2026-12-25), fullscreen back
     lands on portrait first (JS ladder).
     Option A (picked 2026-12-24, his YouTube screenshot): close
     top-right and expand/fullscreen middle are the system PiP
     chrome shown on tap (auto-hide timing is the system's, not
     settable), so the only RemoteAction is pause/play, which
     the system centres at the bottom. Pinch zoom in/out to
     resize is likewise the system PiP window (seamless resize
     enabled below). The manifest already declares
     supportsPictureInPicture; the page shows video alone via
     body.pip-mode. */
  @Volatile private var pipActive = false
  @Volatile private var pipPlaying = false
  private var wasInPip = false
  private var pipExitPending = false
  @Volatile private var pipSourceRect: Rect? = null
  @Volatile private var pipVideoWidth = 0
  @Volatile private var pipVideoHeight = 0
  private var activityResumed = false
  private var webViewPausedForPipDismiss = false

  private fun pipSupported(): Boolean =
    Build.VERSION.SDK_INT >= 26 &&
      packageManager.hasSystemFeature(PackageManager.FEATURE_PICTURE_IN_PICTURE)

  private fun pipAction(action: String, icon: Int, title: String): RemoteAction {
    val intent = Intent(action).setPackage(packageName)
    val pending = PendingIntent.getBroadcast(
      this, action.hashCode(), intent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    return RemoteAction(Icon.createWithResource(this, icon), title, title, pending)
  }

  private fun pipParams(): PictureInPictureParams {
    // Window matches the real picture (clamped to Android's
    // allowed PiP aspect range); 16:9 only before metadata.
    val aspect = if (pipVideoWidth > 0 && pipVideoHeight > 0) {
      val ratio = pipVideoWidth.toDouble() / pipVideoHeight
      when {
        ratio > 2.39 -> Rational(239, 100)
        ratio < 0.418 -> Rational(418, 1000)
        else -> Rational(pipVideoWidth, pipVideoHeight)
      }
    } else Rational(16, 9)
    val builder = PictureInPictureParams.Builder()
      .setAspectRatio(aspect)
      // Single action = pause/play bottom-centre (Option A);
      // close (top-right) + expand (middle) are system chrome.
      .setActions(listOf(
        if (pipPlaying)
          pipAction(ACTION_PIP_TOGGLE, R.drawable.ic_pip_pause, "Pause")
        else
          pipAction(ACTION_PIP_TOGGLE, R.drawable.ic_pip_play, "Play")))
    pipSourceRect?.let { builder.setSourceRectHint(it) }
    if (Build.VERSION.SDK_INT >= 31) {
      // Swipe-home auto-enter while a match is open; JS state
      // turns it back off when the player closes/minis.
      builder.setAutoEnterEnabled(pipActive)
      // Pinch zoom in/out resizes the PiP window smoothly.
      builder.setSeamlessResizeEnabled(true)
    }
    return builder.build()
  }

  private fun enterPipNow() {
    if (!pipSupported() || !pipActive || isInPictureInPictureMode) return
    try { enterPictureInPictureMode(pipParams()) } catch (_: Exception) {}
  }

  private val pipReceiver = object : BroadcastReceiver() {
    override fun onReceive(context: Context?, intent: Intent?) {
      when (intent?.action) {
        ACTION_PIP_TOGGLE -> mainWebView?.evaluateJavascript(
          "window.__vertexPipToggle && window.__vertexPipToggle()", null)
      }
    }
  }

  override fun onUserLeaveHint() {
    // Home / recents / swipe away while a match is open
    // (portrait or fullscreen): shrink to PiP, keep playing.
    if (pipActive) enterPipNow()
    super.onUserLeaveHint()
  }

  override fun onPictureInPictureModeChanged(
    isInPictureInPictureMode: Boolean,
    newConfig: android.content.res.Configuration
  ) {
    super.onPictureInPictureModeChanged(isInPictureInPictureMode, newConfig)
    if (isInPictureInPictureMode) {
      wasInPip = true
      // A held resume frame from an earlier minimize is the wrong
      // size/content now; it must never cover the PiP expand.
      removeResumeOverlay()
      lastFrame?.let { if (!it.isRecycled) it.recycle() }
      lastFrame = null
    } else if (wasInPip) {
      // Expand or dismiss: the next onResume is a PiP return,
      // not a minimize return — no held-frame overlay (it showed
      // a wrong-size frame, then black, Shihab 2026-12-25).
      pipExitPending = true
      wasInPip = false
    }
    mainWebView?.evaluateJavascript(
      "window.__vertexPipMode && window.__vertexPipMode($isInPictureInPictureMode)",
      null)
    if (!isInPictureInPictureMode && pipActive) {
      // Leaving PiP is either expand (activity resumes at once)
      // or the system close X / drag-dismiss (it does not).
      // Give expand a moment; if still not resumed, the user
      // closed the PiP window: stop playback like YouTube.
      mainHandler.postDelayed({
        if (!activityResumed && !isInPictureInPictureMode && pipActive) {
          pipActive = false
          mainWebView?.evaluateJavascript(
            "window.__vertexPipClose && window.__vertexPipClose()", null)
          // The stopped activity's JS may not run until the next
          // open, so pause the WebView now to silence audio;
          // onResume undoes this.
          mainWebView?.onPause()
          mainWebView?.pauseTimers()
          webViewPausedForPipDismiss = true
        }
      }, 800)
    }
  }

  private var lastBackWarnAt = 0L
  private var backCallbackAdded = false

  /**
   * System back: TauriActivity sets handleBackNavigation=false,
   * so Wry registers no back callback and Android finished the
   * activity directly — the renderer's history sentinel / popstate
   * never fired on the phone (user video 2026-12-10: back from
   * Channels/Home/More exited with no warning). Intercept here
   * and ask the renderer (window.__vertexNativeBack): it closes
   * exactly one layer, or at Home root shows
   * "Press back again to exit" first and only returns "exit" on
   * the second back within 2s. If the renderer is not booted
   * yet, the same double-back warning runs natively.
   */
  private fun installBackCallback(webView: WebView) {
    if (backCallbackAdded) return
    backCallbackAdded = true
    onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
      override fun handleOnBackPressed() {
        webView.evaluateJavascript(
          "window.__vertexNativeBack ? window.__vertexNativeBack() : 'unhandled'"
        ) { result ->
          when {
            result != null && result.contains("exit") -> finish()
            result != null && result.contains("handled") -> Unit
            else -> {
              val now = System.currentTimeMillis()
              if (now - lastBackWarnAt < 2000) {
                lastBackWarnAt = 0L
                finish()
              } else {
                lastBackWarnAt = now
                Toast.makeText(
                  this@MainActivity, "Press back again to exit", Toast.LENGTH_SHORT
                ).show()
              }
            }
          }
        }
      }
    })
  }

  private var mainWebView: WebView? = null

  /**
   * No black screen on minimize -> immediate reopen (Shihab video
   * 2026-12-24: Channels, minimize, reopen at once, ~1.5s of pure
   * black before the page paints). The process and page survive;
   * what is lost is the WebView surface — Android discards it on
   * stop and the first frame back is the dark window background
   * while the page re-rasters. So: keep the last composited frame
   * (half-size, memory only) and hold it over the window on
   * resume until the WebView reports its first real frame ready
   * (postVisualStateCallback), then drop it in the same vsync.
   * The user sees the exact page they left, never black.
   */
  private var lastFrame: Bitmap? = null
  private var resumeOverlay: ImageView? = null
  private var overlayFrame: Bitmap? = null
  private var visualRequestId = 0L
  private val mainHandler = Handler(Looper.getMainLooper())
  private val removeOverlayRunnable = Runnable { removeResumeOverlay() }

  private fun captureLastFrame() {
    val webView = mainWebView ?: return
    val w = webView.width
    val h = webView.height
    if (w <= 0 || h <= 0) return
    // Half size: a quarter of the memory, indistinguishable for
    // the fraction of a second it is on screen.
    val bitmap = try {
      Bitmap.createBitmap(maxOf(1, w / 2), maxOf(1, h / 2), Bitmap.Config.ARGB_8888)
    } catch (e: OutOfMemoryError) {
      return
    }
    if (Build.VERSION.SDK_INT >= 26) {
      // PixelCopy reads the composited window surface (video
      // included) without forcing the page to re-render.
      try {
        PixelCopy.request(
          window, Rect(0, 0, w, h), bitmap,
          { result ->
            if (result == PixelCopy.SUCCESS) {
              val old = lastFrame
              lastFrame = bitmap
              if (old != null && old !== bitmap && overlayFrame == null) {
                old.recycle()
              }
            } else {
              bitmap.recycle()
            }
          },
          mainHandler
        )
        return
      } catch (e: Exception) {
        // fall through to the draw path
      }
    }
    try {
      val canvas = Canvas(bitmap)
      canvas.scale(0.5f, 0.5f)
      webView.draw(canvas)
      val old = lastFrame
      lastFrame = bitmap
      if (old != null && old !== bitmap && overlayFrame == null) {
        old.recycle()
      }
    } catch (e: Exception) {
      bitmap.recycle()
    }
  }

  private fun showResumeOverlay() {
    val frame = lastFrame ?: return
    if (frame.isRecycled) return
    val decor = window.decorView as? ViewGroup ?: return
    removeResumeOverlay()
    val overlay = ImageView(this).apply {
      setImageBitmap(frame)
      scaleType = ImageView.ScaleType.FIT_XY
      isClickable = false
      isFocusable = false
      importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
    }
    decor.addView(
      overlay,
      FrameLayout.LayoutParams(
        ViewGroup.LayoutParams.MATCH_PARENT,
        ViewGroup.LayoutParams.MATCH_PARENT
      )
    )
    resumeOverlay = overlay
    overlayFrame = frame
    // Safety: never trap the app under a stale frame.
    mainHandler.removeCallbacks(removeOverlayRunnable)
    mainHandler.postDelayed(removeOverlayRunnable, 2500)
  }

  private fun removeResumeOverlay() {
    mainHandler.removeCallbacks(removeOverlayRunnable)
    val overlay = resumeOverlay ?: return
    resumeOverlay = null
    (overlay.parent as? ViewGroup)?.removeView(overlay)
    overlay.setImageBitmap(null)
    val shown = overlayFrame
    overlayFrame = null
    if (shown != null && shown !== lastFrame && !shown.isRecycled) shown.recycle()
  }

  override fun onPause() {
    activityResumed = false
    if (isInPictureInPictureMode) {
      // PiP: the activity pauses but stays visible. Wry's
      // onPause pauses the WebView, which froze/blacked the
      // video in the PiP window (Shihab 2026-12-25) — keep the
      // WebView resumed so playback keeps painting. Expand
      // calls onResume as usual; dismiss reaches onStop.
      mainWebView?.onResume()
      return
    }
    // Capture while the surface is still composited, before
    // Wry pauses the WebView.
    captureLastFrame()
    super.onPause()
  }

  override fun onResume() {
    super.onResume()
    activityResumed = true
    if (webViewPausedForPipDismiss) {
      webViewPausedForPipDismiss = false
      mainWebView?.resumeTimers()
      mainWebView?.onResume()
    }
    if (pipExitPending || wasInPip) {
      pipExitPending = false
      wasInPip = false
      removeResumeOverlay()
      mainWebView?.invalidate()
      return
    }
    val webView = mainWebView ?: return
    showResumeOverlay()
    webView.invalidate()
    webView.postInvalidateOnAnimation()
    val requestId = ++visualRequestId
    webView.postVisualStateCallback(
      requestId,
      object : WebView.VisualStateCallback() {
        override fun onComplete(id: Long) {
          if (id != visualRequestId) return
          // First real frame is ready: drop the held frame on
          // the next animation tick so the swap lands in the
          // same vsync as the WebView frame, no black gap.
          window.decorView.postOnAnimation { removeResumeOverlay() }
        }
      }
    )
  }

  override fun onNewIntent(intent: Intent) {
    super.onNewIntent(intent)
    setIntent(intent)
    val eventId = intent.getLongExtra(ScoreNotifyService.EXTRA_SCORE_EVENT_ID, 0)
    if (eventId > 0) {
      pendingScoreEventId = eventId
      mainWebView?.evaluateJavascript(
        "window.__vertexOpenScoreEvent && window.__vertexOpenScoreEvent($eventId)"
      ) { result ->
        // Delivered live: clear so the next cold start does not
        // reopen this match. "null" = handler not booted yet,
        // keep pending for consumeScoreEvent().
        if (result != null && result != "null") pendingScoreEventId = 0
      }
    }
  }

  override fun onWebViewCreate(webView: WebView) {
    mainWebView = webView
    // Dark WebView surface (#0C0A0E, the app --bg; splash tile
    // colour): matches the logo-only splash, so there is no white
    // flash before the first frame.
    webView.setBackgroundColor(Color.rgb(12, 10, 14))
    // No forced hardware layer (removed 2026-12-24): pinning the
    // whole page into one hardware layer means its texture is
    // discarded when the surface dies on minimize, and the entire
    // page must re-raster before anything paints — the black
    // screen on immediate reopen. The WebView's default tiled
    // raster repaints incrementally; the held last frame above
    // covers the gap either way.
    webView.setLayerType(View.LAYER_TYPE_NONE, null)
    window.decorView.setBackgroundColor(Color.rgb(12, 10, 14))
    super.onWebViewCreate(webView)
    webView.addJavascriptInterface(PlayerFullscreenBridge(), "VertexNative")
    installBackCallback(webView)
  }

  companion object {
    private const val ACTION_PIP_TOGGLE = "tv.vertex.desktop.PIP_TOGGLE"
  }
}
