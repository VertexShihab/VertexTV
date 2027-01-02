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
import android.view.WindowManager
import android.webkit.WebView
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.Toast
import androidx.activity.OnBackPressedCallback
import androidx.activity.enableEdgeToEdge
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import android.util.Base64
import android.view.SurfaceView
import androidx.media3.common.AudioAttributes
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.MimeTypes
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.common.TrackSelectionOverride
import androidx.media3.common.TrackSelectionParameters
import androidx.media3.common.Tracks
import androidx.media3.common.VideoSize
import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.DefaultLoadControl
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.drm.DefaultDrmSessionManager
import androidx.media3.exoplayer.drm.FrameworkMediaDrm
import androidx.media3.exoplayer.drm.LocalMediaDrmCallback
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory
import androidx.media3.exoplayer.trackselection.DefaultTrackSelector
import androidx.media3.ui.AspectRatioFrameLayout
import androidx.media3.ui.PlayerView
import org.json.JSONArray
import org.json.JSONObject

@OptIn(UnstableApi::class)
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
    releaseNativePlayer()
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
      // Keep the screen on only while a stream is actually
      // playing (player/mini/PiP); cleared on pause/close so
      // the phone can sleep normally everywhere else. No
      // wake-lock permission needed for the window flag.
      runOnUiThread {
        try {
          if (active && playing) {
            window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
          } else {
            window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
          }
        } catch (_: Exception) {}
      }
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

    /* ---- Native Media3 engine (engine only) ----
       The JS player UI, button positions and popups stay exactly
       as they are; JS punches a transparent hole where the video
       sits and this bridge plays into a PlayerView behind the
       WebView at the rect JS reports. Events go back through
       window.__vertexNativeEvent(jsonString). */
    @JavascriptInterface
    fun nativeIsAvailable(): Boolean = true

    @JavascriptInterface
    fun nativePlay(
      url: String, kind: String, drmJson: String, isLive: Boolean,
      maxHeight: Int, maxBitrateKbps: Int, exactHeight: Int,
      startPosSec: Double, speed: Float, volume: Float,
      muted: Boolean, bufferPref: String
    ): Boolean {
      if (url.isBlank() || isFinishing || isDestroyed) return false
      // Parse DRM here so a scheme native cannot do (anything but
      // ClearKey) returns false at once and JS falls back to its
      // web engine. Never log the URL or the keys.
      val clearKeyJwk = try {
        parseClearKeyJwk(drmJson)
      } catch (_: Exception) {
        return false
      }
      runOnUiThread {
        nativePlayInternal(
          url, kind, clearKeyJwk, isLive, maxHeight, maxBitrateKbps,
          exactHeight, startPosSec, speed, volume, muted, bufferPref)
      }
      return true
    }

    @JavascriptInterface
    fun nativePause() {
      runOnUiThread {
        exoPlayer?.pause()
        sendNativeState()
      }
    }

    @JavascriptInterface
    fun nativeResume() {
      runOnUiThread {
        val player = exoPlayer
        if (player != null) {
          if (player.playbackState == Player.STATE_ENDED) {
            player.seekToDefaultPosition()
          }
          player.play()
          sendNativeState()
        }
      }
    }

    @JavascriptInterface
    fun nativeStop() {
      runOnUiThread { nativeStopInternal() }
    }

    @JavascriptInterface
    fun nativeSeek(sec: Double) {
      runOnUiThread {
        exoPlayer?.seekTo((sec * 1000).toLong().coerceAtLeast(0L))
        if (nativeLoaded) startNativeTicker()
        sendNativeState()
      }
    }

    @JavascriptInterface
    fun nativeSetSpeed(speed: Float) {
      runOnUiThread {
        if (speed > 0f) exoPlayer?.setPlaybackSpeed(speed)
      }
    }

    @JavascriptInterface
    fun nativeSetVolume(volume: Float, muted: Boolean) {
      runOnUiThread {
        exoPlayer?.volume = if (muted) 0f else volume.coerceIn(0f, 1f)
      }
    }

    @JavascriptInterface
    fun nativeSetQuality(maxHeight: Int, maxBitrateKbps: Int, exactHeight: Int) {
      runOnUiThread {
        nativeMaxHeight = maxHeight
        nativeMaxBitrateKbps = maxBitrateKbps
        nativeExactHeight = exactHeight
        exactOverrideApplied = false
        applyNativeQuality()
        sendNativeState()
      }
    }

    /** Device px in window coords; mode 0=fit 1=fill 2=zoom. */
    @JavascriptInterface
    fun nativeSetRect(left: Int, top: Int, right: Int, bottom: Int, resizeMode: Int) {
      runOnUiThread {
        if (right > left && bottom > top) {
          nativeRect = Rect(left, top, right, bottom)
        }
        nativeResizeMode = resizeMode
        ensureNativeViews()
        applyNativeRect()
      }
    }

    @JavascriptInterface
    fun nativeSetVisible(visible: Boolean) {
      runOnUiThread {
        if (visible) ensureNativeViews()
        playerView?.visibility = if (visible) View.VISIBLE else View.GONE
        if (visible) applyNativeRect()
      }
    }

    @JavascriptInterface
    fun nativeFreeze() {
      runOnUiThread { nativeFreezeInternal() }
    }

    @JavascriptInterface
    fun nativeClearFreeze() {
      runOnUiThread { clearNativeFreeze() }
    }

    /** Surround behind the transparent hole follows the app
     *  theme, so light theme does not read dark around the
     *  player. PlayerView letterbox stays black. */
    @JavascriptInterface
    fun nativeSetBackdrop(dark: Boolean) {
      runOnUiThread {
        val color = if (dark) Color.rgb(12, 10, 14) else Color.rgb(246, 244, 248)
        window.decorView.setBackgroundColor(color)
        (mainWebView?.parent as? View)?.setBackgroundColor(color)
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
          // JS close below also stops native, but its JS may not
          // run until the next open; stop the engine here too so
          // a dismissed PiP never keeps playing audio.
          nativeStopInternal()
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
    // Not PiP: the app is leaving the screen, so the native
    // engine pauses with it (the WebView engine always did via
    // Wry's onPause). No auto-resume here: JS owns play state
    // and resumes if it still wants playback on return.
    if (nativeLoaded) {
      exoPlayer?.pause()
      sendNativeState()
    }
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
    // Transparent WebView surface: the native PlayerView sits
    // behind it and shows through the hole the page leaves over
    // the video rect. No white flash before first paint: the
    // window decor below stays dark #0C0A0E (the app --bg;
    // splash tile colour), and the page paints its own
    // background everywhere except the video rect.
    webView.setBackgroundColor(Color.TRANSPARENT)
    // No forced hardware layer (removed 2026-12-24): pinning the
    // whole page into one hardware layer means its texture is
    // discarded when the surface dies on minimize, and the entire
    // page must re-raster before anything paints — the black
    // screen on immediate reopen. The WebView's default tiled
    // raster repaints incrementally; the held last frame above
    // covers the gap either way.
    webView.setLayerType(View.LAYER_TYPE_NONE, null)
    // The renderer IS the player: do not let Android
    // deprioritise/kill it while the activity is paused in PiP.
    if (Build.VERSION.SDK_INT >= 26) {
      try {
        webView.setRendererPriorityPolicy(
          WebView.RENDERER_PRIORITY_IMPORTANT, false)
      } catch (_: Exception) {}
    }
    window.decorView.setBackgroundColor(Color.rgb(12, 10, 14))
    super.onWebViewCreate(webView)
    webView.addJavascriptInterface(PlayerFullscreenBridge(), "VertexNative")
    installBackCallback(webView)
    // Native PlayerView behind the WebView. The WebView may not
    // have a parent yet here (Rust sets the content view), so
    // also retry when it attaches; native calls retry as well.
    ensureNativeViews()
    webView.addOnAttachStateChangeListener(
      object : View.OnAttachStateChangeListener {
        override fun onViewAttachedToWindow(v: View) {
          ensureNativeViews()
        }

        override fun onViewDetachedFromWindow(v: View) {}
      })
  }

  /* ---- Native Media3 engine ----
     PlayerView (no controller, black) sits BEHIND the WebView;
     the page is transparent only over the video rect, so the
     existing JS controls/popups paint over the native picture
     unchanged. A freeze ImageView sits between the two and
     holds the last frame while JS swaps streams/rects. */
  private var exoPlayer: ExoPlayer? = null
  private var playerView: PlayerView? = null
  private var freezeView: ImageView? = null
  private var freezeBitmap: Bitmap? = null
  private var nativeLoaded = false
  private var nativeBufferPref = ""
  private var nativeMaxHeight = 0
  private var nativeMaxBitrateKbps = 0
  private var nativeExactHeight = 0
  private var exactOverrideApplied = false
  private var nativeRect: Rect? = null
  private var nativeResizeMode = 0
  private var nativeVideoWidth = 0
  private var nativeVideoHeight = 0
  private var ensuringNativeViews = false

  /**
   * Put PlayerView + freeze view directly under the WebView.
   * At onWebViewCreate the WebView may not be attached yet
   * (Rust sets the content view), so this is retried on attach
   * and on every native call that needs the views. A parent
   * that is not a FrameLayout gets wrapped in one, keeping the
   * WebView's old layout params on the wrapper.
   */
  private fun ensureNativeViews(): Boolean {
    if (ensuringNativeViews) return playerView?.parent != null
    val webView = mainWebView ?: return false
    if (playerView?.parent != null && freezeView?.parent != null &&
      playerView?.parent === webView.parent
    ) {
      return true
    }
    var parent = webView.parent as? ViewGroup ?: return false
    ensuringNativeViews = true
    try {
      if (parent !is FrameLayout) {
        val index = parent.indexOfChild(webView).coerceAtLeast(0)
        val oldParams = webView.layoutParams
        parent.removeView(webView)
        val container = FrameLayout(this).apply {
          setBackgroundColor(Color.rgb(12, 10, 14))
        }
        parent.addView(
          container, index,
          oldParams ?: ViewGroup.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            ViewGroup.LayoutParams.MATCH_PARENT))
        container.addView(
          webView,
          FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            ViewGroup.LayoutParams.MATCH_PARENT))
        parent = container
      }
      val pv = playerView ?: PlayerView(this).apply {
        useController = false
        setBackgroundColor(Color.BLACK)
        setShutterBackgroundColor(Color.BLACK)
        visibility = View.GONE
        isClickable = false
        isFocusable = false
        importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
      }
      playerView = pv
      val fv = freezeView ?: ImageView(this).apply {
        scaleType = ImageView.ScaleType.FIT_XY
        setBackgroundColor(Color.BLACK)
        visibility = View.GONE
        isClickable = false
        isFocusable = false
        importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
      }
      freezeView = fv
      (pv.parent as? ViewGroup)?.removeView(pv)
      (fv.parent as? ViewGroup)?.removeView(fv)
      val webIndex = parent.indexOfChild(webView).coerceAtLeast(0)
      parent.addView(
        pv, webIndex,
        FrameLayout.LayoutParams(
          ViewGroup.LayoutParams.MATCH_PARENT,
          ViewGroup.LayoutParams.MATCH_PARENT))
      parent.addView(
        fv, webIndex + 1,
        FrameLayout.LayoutParams(
          ViewGroup.LayoutParams.MATCH_PARENT,
          ViewGroup.LayoutParams.MATCH_PARENT))
      // Hole-punch: the page paints its own background everywhere
      // except the video rect; the dark decor behind stops any
      // white flash before first paint.
      webView.setBackgroundColor(Color.TRANSPARENT)
      exoPlayer?.let { if (pv.player !== it) pv.player = it }
      applyNativeRect()
      // Parent may not be laid out yet on the first call, which
      // would make the window-offset maths below read 0.
      pv.post { applyNativeRect() }
      return true
    } catch (_: Exception) {
      return false
    } finally {
      ensuringNativeViews = false
    }
  }

  /** Position PlayerView + freeze view at the JS rect. The rect
   *  is in window coords; margins are relative to the parent,
   *  so subtract the parent's own window position. */
  private fun applyNativeRect() {
    val pv = playerView ?: return
    pv.resizeMode = when (nativeResizeMode) {
      1 -> AspectRatioFrameLayout.RESIZE_MODE_FILL
      2 -> AspectRatioFrameLayout.RESIZE_MODE_ZOOM
      else -> AspectRatioFrameLayout.RESIZE_MODE_FIT
    }
    val rect = nativeRect ?: return
    val parent = pv.parent as? View ?: return
    val loc = IntArray(2)
    parent.getLocationInWindow(loc)
    val width = rect.width().coerceAtLeast(1)
    val height = rect.height().coerceAtLeast(1)
    pv.layoutParams = FrameLayout.LayoutParams(width, height).apply {
      leftMargin = rect.left - loc[0]
      topMargin = rect.top - loc[1]
    }
    freezeView?.layoutParams = FrameLayout.LayoutParams(width, height).apply {
      leftMargin = rect.left - loc[0]
      topMargin = rect.top - loc[1]
    }
  }

  private fun buildNativePlayer(bufferPref: String): ExoPlayer {
    val (minBufferMs, maxBufferMs) = when (bufferPref) {
      "low" -> 15_000 to 30_000
      "high" -> 60_000 to 120_000
      else -> 30_000 to 60_000
    }
    val loadControl = DefaultLoadControl.Builder()
      .setBufferDurationsMs(minBufferMs, maxBufferMs, 2_500, 5_000)
      .build()
    val audioAttributes = AudioAttributes.Builder()
      .setUsage(C.USAGE_MEDIA)
      .setContentType(C.AUDIO_CONTENT_TYPE_MOVIE)
      .build()
    val player = ExoPlayer.Builder(this)
      .setTrackSelector(DefaultTrackSelector(this))
      .setLoadControl(loadControl)
      .setAudioAttributes(audioAttributes, true)
      .setHandleAudioBecomingNoisy(true)
      .build()
    player.addListener(nativeListener)
    return player
  }

  private fun nativePlayInternal(
    url: String, kind: String, clearKeyJwk: ByteArray?, isLive: Boolean,
    maxHeight: Int, maxBitrateKbps: Int, exactHeight: Int,
    startPosSec: Double, speed: Float, volume: Float,
    muted: Boolean, bufferPref: String
  ) {
    try {
      ensureNativeViews()
      val pref = when (bufferPref.lowercase()) {
        "low" -> "low"
        "high" -> "high"
        else -> "balanced"
      }
      // LoadControl is build-time only: a changed buffer
      // preference rebuilds the player, keeping the PlayerView.
      if (exoPlayer == null || pref != nativeBufferPref) {
        exoPlayer?.release()
        exoPlayer = buildNativePlayer(pref)
        nativeBufferPref = pref
        playerView?.player = exoPlayer
      }
      val player = exoPlayer ?: return
      nativeMaxHeight = maxHeight
      nativeMaxBitrateKbps = maxBitrateKbps
      nativeExactHeight = exactHeight
      exactOverrideApplied = false
      nativeVideoWidth = 0
      nativeVideoHeight = 0
      // Freeze frame stays up until JS clears it on first frame
      // (server switch must not flash black during native load).

      val mimeType = when (kind.lowercase()) {
        "hls" -> MimeTypes.APPLICATION_M3U8
        "dash" -> MimeTypes.APPLICATION_MPD
        "mp4" -> MimeTypes.VIDEO_MP4
        // ts/other: no mime type, let the extractor sniff.
        else -> null
      }
      val itemBuilder = MediaItem.Builder().setUri(url)
      if (mimeType != null) itemBuilder.setMimeType(mimeType)
      if (isLive) {
        val targetOffsetMs = when (pref) {
          "low" -> 10_000L
          "high" -> 30_000L
          else -> 16_000L
        }
        itemBuilder.setLiveConfiguration(
          MediaItem.LiveConfiguration.Builder()
            .setTargetOffsetMs(targetOffsetMs)
            .setMinOffsetMs(6_000L)
            .setMaxOffsetMs(45_000L)
            // No catch-up chase (standing rule): playback speed
            // stays exactly what the user picked.
            .setMinPlaybackSpeed(1.0f)
            .setMaxPlaybackSpeed(1.0f)
            .build())
      }
      if (clearKeyJwk != null) {
        itemBuilder.setDrmConfiguration(
          MediaItem.DrmConfiguration.Builder(C.CLEARKEY_UUID)
            .setMultiSession(false)
            .build())
      }
      val factory = DefaultMediaSourceFactory(this)
      if (clearKeyJwk != null) {
        factory.setDrmSessionManagerProvider {
          DefaultDrmSessionManager.Builder()
            .setUuidAndExoMediaDrmProvider(
              C.CLEARKEY_UUID, FrameworkMediaDrm.DEFAULT_PROVIDER)
            .setMultiSession(false)
            .build(LocalMediaDrmCallback(clearKeyJwk))
        }
      }
      player.setMediaSource(
        factory.createMediaSource(itemBuilder.build()),
        if (startPosSec > 0) (startPosSec * 1000).toLong() else C.TIME_UNSET)
      // Cap applies from the first segment; an exact-height
      // override is added when tracks arrive (see listener).
      applyNativeQuality()
      player.setPlaybackSpeed(if (speed > 0f) speed else 1.0f)
      player.volume = if (muted) 0f else volume.coerceIn(0f, 1f)
      nativeLoaded = true
      playerView?.visibility = View.VISIBLE
      applyNativeRect()
      player.prepare()
      player.playWhenReady = true
      startNativeTicker()
      sendNativeState()
    } catch (e: Exception) {
      // Class name only: exception messages can carry the URL.
      nativeLoaded = false
      stopNativeTicker()
      sendNativeEvent(
        JSONObject()
          .put("type", "error")
          .put("code", "native")
          .put("message", e.javaClass.simpleName))
    }
  }

  private fun nativeStopInternal() {
    stopNativeTicker()
    nativeLoaded = false
    exoPlayer?.stop()
    exoPlayer?.clearMediaItems()
    playerView?.visibility = View.GONE
    clearNativeFreeze()
  }

  private fun releaseNativePlayer() {
    stopNativeTicker()
    nativeLoaded = false
    try {
      playerView?.player = null
    } catch (_: Exception) {}
    exoPlayer?.release()
    exoPlayer = null
    clearNativeFreeze()
  }

  /**
   * Quality caps / exact pick. 0 = no cap. Exact height picks
   * the track at that height (closest at or below, else the
   * lowest) once tracks are known; until then it acts as a
   * max-height constraint so the first segments are not huge.
   */
  private fun applyNativeQuality() {
    val player = exoPlayer ?: return
    val builder = TrackSelectionParameters.DEFAULT.buildUpon()
    if (nativeMaxBitrateKbps > 0) {
      builder.setMaxVideoBitrate(nativeMaxBitrateKbps * 1000)
    }
    if (nativeExactHeight > 0) {
      var bestGroup: Tracks.Group? = null
      var bestIndex = -1
      var bestHeight = -1
      var bestBitrate = -1
      var minGroup: Tracks.Group? = null
      var minIndex = -1
      var minHeight = Int.MAX_VALUE
      for (group in player.currentTracks.groups) {
        if (group.type != C.TRACK_TYPE_VIDEO) continue
        for (i in 0 until group.length) {
          val format = group.getTrackFormat(i)
          val height = format.height
          if (height <= 0) continue
          if (height < minHeight) {
            minHeight = height
            minGroup = group
            minIndex = i
          }
          if (height <= nativeExactHeight &&
            (height > bestHeight ||
              (height == bestHeight && format.bitrate > bestBitrate))
          ) {
            bestHeight = height
            bestBitrate = format.bitrate
            bestGroup = group
            bestIndex = i
          }
        }
      }
      val chosenGroup = bestGroup ?: minGroup
      val chosenIndex = if (bestGroup != null) bestIndex else minIndex
      if (chosenGroup != null && chosenIndex >= 0) {
        builder.addOverride(
          TrackSelectionOverride(chosenGroup.mediaTrackGroup, chosenIndex))
        exactOverrideApplied = true
      } else {
        builder.setMaxVideoSize(Int.MAX_VALUE, nativeExactHeight)
      }
    } else if (nativeMaxHeight > 0) {
      builder.setMaxVideoSize(Int.MAX_VALUE, nativeMaxHeight)
    }
    player.trackSelectionParameters = builder.build()
  }

  private val nativeListener = object : Player.Listener {
    override fun onPlaybackStateChanged(playbackState: Int) {
      sendNativeState()
      if (playbackState == Player.STATE_ENDED) {
        sendNativeEvent(JSONObject().put("type", "ended"))
      }
    }

    override fun onIsPlayingChanged(isPlaying: Boolean) {
      sendNativeState()
    }

    override fun onPlayerError(error: PlaybackException) {
      nativeLoaded = false
      stopNativeTicker()
      sendNativeEvent(
        JSONObject()
          .put("type", "error")
          .put("code", error.errorCodeName)
          .put("message", error.message ?: error.errorCodeName))
      sendNativeState()
    }

    override fun onTracksChanged(tracks: Tracks) {
      if (nativeExactHeight > 0 && !exactOverrideApplied) {
        applyNativeQuality()
      }
      sendNativeState()
    }

    override fun onVideoSizeChanged(videoSize: VideoSize) {
      nativeVideoWidth = videoSize.width
      nativeVideoHeight = videoSize.height
      sendNativeState()
    }

    override fun onRenderedFirstFrame() {
      sendNativeEvent(JSONObject().put("type", "firstFrame"))
      sendNativeState()
    }
  }

  private val nativeTicker = object : Runnable {
    override fun run() {
      if (!nativeLoaded) return
      sendNativeState()
      mainHandler.postDelayed(this, 500)
    }
  }

  private fun startNativeTicker() {
    mainHandler.removeCallbacks(nativeTicker)
    mainHandler.postDelayed(nativeTicker, 500)
  }

  private fun stopNativeTicker() {
    mainHandler.removeCallbacks(nativeTicker)
  }

  private fun sendNativeEvent(event: JSONObject) {
    val webView = mainWebView ?: return
    val json = event.toString()
    webView.evaluateJavascript(
      "window.__vertexNativeEvent && window.__vertexNativeEvent(" +
        JSONObject.quote(json) + ")",
      null)
  }

  private fun sendNativeState() {
    val player = exoPlayer ?: return
    val state = player.playbackState
    val positionSec = player.currentPosition.coerceAtLeast(0L) / 1000.0
    val durationMs = player.duration
    val bufferedMs = player.bufferedPosition
    val videoWidth =
      if (nativeVideoWidth > 0) nativeVideoWidth else player.videoSize.width
    val videoHeight =
      if (nativeVideoHeight > 0) nativeVideoHeight else player.videoSize.height

    val seen = HashSet<String>()
    val levels = mutableListOf<Triple<Int, Int, Int>>()
    var currentHeight = 0
    var currentBitrate = 0
    for (group in player.currentTracks.groups) {
      if (group.type != C.TRACK_TYPE_VIDEO) continue
      for (i in 0 until group.length) {
        val format = group.getTrackFormat(i)
        if (format.height > 0) {
          val bitrate = format.bitrate.coerceAtLeast(0)
          if (seen.add("${format.height}:$bitrate")) {
            levels.add(Triple(format.height, bitrate, format.width.coerceAtLeast(0)))
          }
        }
        if (group.isTrackSelected(i)) {
          currentHeight = format.height.coerceAtLeast(0)
          currentBitrate = format.bitrate.coerceAtLeast(0)
        }
      }
    }
    levels.sortWith(compareBy({ it.first }, { it.second }))
    val levelsJson = JSONArray()
    for ((height, bitrate, width) in levels) {
      levelsJson.put(
        JSONObject()
          .put("height", height)
          .put("bitrate", bitrate)
          .put("width", width))
    }
    if (currentHeight == 0) currentHeight = videoHeight.coerceAtLeast(0)

    sendNativeEvent(
      JSONObject()
        .put("type", "state")
        // Intent, not isPlaying: buffering must not flip the JS
        // play/pause icon while the user still wants playback.
        .put(
          "playing",
          player.playWhenReady &&
            state != Player.STATE_ENDED && state != Player.STATE_IDLE)
        .put("buffering", state == Player.STATE_BUFFERING)
        .put("ended", state == Player.STATE_ENDED)
        .put("position", positionSec)
        .put(
          "duration",
          if (durationMs == C.TIME_UNSET || durationMs <= 0) 0.0
          else durationMs / 1000.0)
        .put(
          "buffered",
          if (bufferedMs < 0) positionSec else bufferedMs / 1000.0)
        .put("videoWidth", videoWidth.coerceAtLeast(0))
        .put("videoHeight", videoHeight.coerceAtLeast(0))
        .put("levels", levelsJson)
        .put("currentHeight", currentHeight)
        .put("currentBitrate", currentBitrate))
  }

  /**
   * drmJson "" -> null (no DRM). ClearKey -> JWK bytes for
   * LocalMediaDrmCallback. Anything else throws, which the
   * bridge turns into a false return so JS falls back.
   */
  private fun parseClearKeyJwk(drmJson: String): ByteArray? {
    if (drmJson.isBlank()) return null
    val root = JSONObject(drmJson)
    if (root.optString("scheme") != "clearkey") {
      throw IllegalArgumentException("unsupported drm scheme")
    }
    val keysIn = root.getJSONArray("keys")
    if (keysIn.length() == 0) throw IllegalArgumentException("no keys")
    val keysOut = JSONArray()
    for (i in 0 until keysIn.length()) {
      val entry = keysIn.getJSONObject(i)
      keysOut.put(
        JSONObject()
          .put("kty", "oct")
          .put("k", base64Url(hexToBytes(entry.getString("key"))))
          .put("kid", base64Url(hexToBytes(entry.getString("kid")))))
    }
    return JSONObject()
      .put("keys", keysOut)
      .put("type", "temporary")
      .toString()
      .toByteArray(Charsets.UTF_8)
  }

  private fun hexToBytes(hex: String): ByteArray {
    val clean = hex.trim()
    require(clean.length % 2 == 0) { "odd hex length" }
    return ByteArray(clean.length / 2) { i ->
      clean.substring(i * 2, i * 2 + 2).toInt(16).toByte()
    }
  }

  private fun base64Url(bytes: ByteArray): String =
    Base64.encodeToString(
      bytes, Base64.URL_SAFE or Base64.NO_PADDING or Base64.NO_WRAP)

  /** Hold the current native frame over the PlayerView while JS
   *  swaps stream/rect, so the hole never flashes black. */
  private fun nativeFreezeInternal() {
    ensureNativeViews()
    val pv = playerView ?: return
    val surfaceView = pv.videoSurfaceView as? SurfaceView ?: return
    if (surfaceView.width <= 0 || surfaceView.height <= 0) return
    val surface = surfaceView.holder?.surface ?: return
    if (!surface.isValid) return
    val bitmap = try {
      Bitmap.createBitmap(
        surfaceView.width, surfaceView.height, Bitmap.Config.ARGB_8888)
    } catch (_: OutOfMemoryError) {
      return
    }
    try {
      // Surface overload (API 24+, our minSdk): copies the
      // composited video surface, secure content excluded.
      PixelCopy.request(
        surface, null, bitmap,
        { result ->
          if (result == PixelCopy.SUCCESS) {
            val old = freezeBitmap
            freezeBitmap = bitmap
            freezeView?.setImageBitmap(bitmap)
            freezeView?.visibility = View.VISIBLE
            applyNativeRect()
            if (old != null && old !== bitmap && !old.isRecycled) {
              old.recycle()
            }
          } else {
            bitmap.recycle()
          }
        },
        mainHandler)
    } catch (_: Exception) {
      bitmap.recycle()
    }
  }

  private fun clearNativeFreeze() {
    freezeView?.visibility = View.GONE
    freezeView?.setImageBitmap(null)
    freezeBitmap?.let { if (!it.isRecycled) it.recycle() }
    freezeBitmap = null
  }

  companion object {
    private const val ACTION_PIP_TOGGLE = "tv.vertex.desktop.PIP_TOGGLE"
  }
}
