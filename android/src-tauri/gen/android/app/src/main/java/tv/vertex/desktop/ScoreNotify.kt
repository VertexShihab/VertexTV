package tv.vertex.desktop

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import androidx.core.app.NotificationCompat
import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

/**
 * Favourite team/player match notifications (Shihab, 2026-12-23):
 * goal, match start, lineup confirmed — immediate on mobile.
 *
 * Route: a foreground service polls Sofascore live events every
 * 60s while follows exist (api.sofascore1.com mirror, app UA —
 * probed live 200 2026-12-26; api.sofascore.com 403s often). WorkManager's
 * 15-minute floor is too slow for goals, and the ws.sofascore.com
 * socket is undocumented, so polling is the honest mechanism.
 * Cost: one small request/minute + a persistent low-importance
 * notification while following; service stops when follows empty.
 * Lineup/start checks run on the same loop at a slower cadence
 * against each followed team's next event.
 */
object ScoreFollowStore {
  private const val PREFS = "vertex_score_notify"
  private const val KEY = "payload"

  fun save(context: Context, json: String) {
    context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
      .edit().putString(KEY, json).apply()
  }

  fun load(context: Context): JSONObject =
    try {
      JSONObject(
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
          .getString(KEY, "{}") ?: "{}"
      )
    } catch (e: Exception) {
      JSONObject()
    }

  /** Team ids to watch: team follows + player follows' teamId
   *  + per-match bell follows' both teams (for seeding/lineup). */
  fun watchedTeamIds(payload: JSONObject): Set<Long> {
    val ids = mutableSetOf<Long>()
    val follows = payload.optJSONArray("follows") ?: JSONArray()
    for (i in 0 until follows.length()) {
      val f = follows.optJSONObject(i) ?: continue
      when (f.optString("type")) {
        "team" -> f.optLong("id", 0).takeIf { it > 0 }?.let { ids.add(it) }
        "player" -> f.optLong("teamId", 0).takeIf { it > 0 }?.let { ids.add(it) }
        "match" -> {
          f.optLong("homeId", 0).takeIf { it > 0 }?.let { ids.add(it) }
          f.optLong("awayId", 0).takeIf { it > 0 }?.let { ids.add(it) }
        }
      }
    }
    return ids
  }

  /** Teams followed for every match (not just one bell match). */
  fun teamFollowIds(payload: JSONObject): Set<Long> {
    val ids = mutableSetOf<Long>()
    val follows = payload.optJSONArray("follows") ?: JSONArray()
    for (i in 0 until follows.length()) {
      val f = follows.optJSONObject(i) ?: continue
      val id = when (f.optString("type")) {
        "team" -> f.optLong("id", 0)
        "player" -> f.optLong("teamId", 0)
        else -> 0
      }
      if (id > 0) ids.add(id)
    }
    return ids
  }

  /** Event ids with a per-match bell on them. */
  fun watchedMatchIds(payload: JSONObject): Set<Long> {
    val ids = mutableSetOf<Long>()
    val follows = payload.optJSONArray("follows") ?: JSONArray()
    for (i in 0 until follows.length()) {
      val f = follows.optJSONObject(i) ?: continue
      if (f.optString("type") == "match") {
        f.optLong("id", 0).takeIf { it > 0 }?.let { ids.add(it) }
      }
    }
    return ids
  }

  fun notifyEnabled(payload: JSONObject, kind: String): Boolean =
    payload.optJSONObject("notify")?.optBoolean(kind, true) ?: true
}

/** Pure detection logic, unit-tested without Android. */
object ScoreNotifyLogic {
  data class EventState(
    val id: Long,
    val homeId: Long,
    val awayId: Long,
    val homeName: String,
    val awayName: String,
    val homeScore: Int,
    val awayScore: Int,
    val statusType: String, // notstarted | inprogress | finished
    val startTimestamp: Long,
  )

  data class Alert(val kind: String, val eventId: Long, val title: String, val body: String)

  fun parseEvents(payload: JSONObject): List<EventState> {
    val events = payload.optJSONArray("events") ?: return emptyList()
    val out = mutableListOf<EventState>()
    for (i in 0 until events.length()) {
      val e = events.optJSONObject(i) ?: continue
      val home = e.optJSONObject("homeTeam") ?: continue
      val away = e.optJSONObject("awayTeam") ?: continue
      out.add(
        EventState(
          id = e.optLong("id"),
          homeId = home.optLong("id"),
          awayId = away.optLong("id"),
          homeName = home.optString("name"),
          awayName = away.optString("name"),
          homeScore = e.optJSONObject("homeScore")?.optInt("current", 0) ?: 0,
          awayScore = e.optJSONObject("awayScore")?.optInt("current", 0) ?: 0,
          statusType = e.optJSONObject("status")?.optString("type") ?: "",
          startTimestamp = e.optLong("startTimestamp"),
        )
      )
    }
    return out
  }

  /**
   * Diff previous vs current live states for watched teams.
   * First sighting of an already-live match alerts nothing
   * (no goal spam on service start); a watched match appearing
   * live after being seen not-started is a match-start alert.
   */
  fun diff(
    previous: Map<Long, EventState>,
    current: List<EventState>,
    watched: Set<Long>,
    goalOn: Boolean,
    startOn: Boolean,
    watchedMatches: Set<Long> = emptySet(),
  ): List<Alert> {
    val alerts = mutableListOf<Alert>()
    for (ev in current) {
      if (ev.id !in watchedMatches
        && ev.homeId !in watched && ev.awayId !in watched) continue
      val prev = previous[ev.id] ?: continue
      val scoreLine = "${ev.homeName} ${ev.homeScore} – ${ev.awayScore} ${ev.awayName}"
      if (startOn && prev.statusType == "notstarted" && ev.statusType == "inprogress") {
        alerts.add(Alert("start", ev.id, "Match started", scoreLine))
      }
      if (goalOn && ev.statusType == "inprogress"
        && (ev.homeScore > prev.homeScore || ev.awayScore > prev.awayScore)
      ) {
        alerts.add(Alert("goal", ev.id, "Goal", scoreLine))
      }
    }
    return alerts
  }

  /** Lineup alert once per event when confirmed within 2h of kickoff. */
  fun lineupDue(
    event: EventState,
    confirmed: Boolean,
    alreadyAlerted: Set<Long>,
    nowSeconds: Long,
  ): Boolean =
    confirmed && event.id !in alreadyAlerted
      && event.statusType == "notstarted"
      && event.startTimestamp - nowSeconds in 0..7200
}

class ScoreNotifyService : Service() {
  @Volatile private var running = false
  private var thread: Thread? = null
  private var previous: Map<Long, ScoreNotifyLogic.EventState> = emptyMap()
  private val lineupAlerted = mutableSetOf<Long>()
  private var cycle = 0

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    val payload = ScoreFollowStore.load(this)
    if (ScoreFollowStore.watchedTeamIds(payload).isEmpty()) {
      stopSelf()
      return START_NOT_STICKY
    }
    ensureChannels()
    val note = NotificationCompat.Builder(this, CHANNEL_QUIET)
      .setSmallIcon(R.drawable.ic_stat_vertextv)
      .setContentTitle("VertexTV")
      .setContentText("Watching your favourite teams")
      .setOngoing(true)
      .setPriority(NotificationCompat.PRIORITY_LOW)
      .build()
    if (Build.VERSION.SDK_INT >= 34) {
      startForeground(4711, note, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC)
    } else {
      startForeground(4711, note)
    }
    if (!running) {
      running = true
      thread = Thread { loop() }.apply { isDaemon = true; start() }
    }
    return START_STICKY
  }

  override fun onDestroy() {
    running = false
    thread?.interrupt()
    super.onDestroy()
  }

  private fun loop() {
    while (running) {
      try {
        pollOnce()
      } catch (e: Exception) {
        // Network blip: keep the last state, retry next cycle.
      }
      try {
        Thread.sleep(120_000)
      } catch (e: InterruptedException) {
        return
      }
    }
  }

  private fun fetchJson(url: String): JSONObject? {
    val conn = URL(url).openConnection() as HttpURLConnection
    conn.connectTimeout = 10_000
    conn.readTimeout = 10_000
    conn.setRequestProperty("User-Agent", "VertexTV Android")
    conn.setRequestProperty("Accept", "application/json")
    return try {
      if (conn.responseCode != 200) null
      else JSONObject(conn.inputStream.bufferedReader().readText())
    } finally {
      conn.disconnect()
    }
  }

  private fun pollOnce() {
    val payload = ScoreFollowStore.load(this)
    val watched = ScoreFollowStore.watchedTeamIds(payload)
    if (watched.isEmpty()) {
      stopSelf()
      return
    }
    cycle++
    val live = fetchJson("https://api.sofascore1.com/api/v1/sport/football/events/live")
    if (live != null) {
      val current = ScoreNotifyLogic.parseEvents(live)
      val alerts = ScoreNotifyLogic.diff(
        previous, current, ScoreFollowStore.teamFollowIds(payload),
        goalOn = ScoreFollowStore.notifyEnabled(payload, "goal"),
        startOn = ScoreFollowStore.notifyEnabled(payload, "start"),
        watchedMatches = ScoreFollowStore.watchedMatchIds(payload),
      )
      alerts.forEach { postAlert(it) }
      // Keep not-started sightings too so start transitions fire:
      // merge current over previous, pruning finished matches.
      val merged = previous.toMutableMap()
      current.forEach { merged[it.id] = it }
      previous = merged.filterValues { it.statusType != "finished" }
    }
    // Every ~10 minutes: next event per watched team, for
    // match-start pre-seeding and lineup-confirmed checks.
    // Runs regardless of the lineup toggle: pre-seeding is what
    // lets the match-start alert fire at all (first sighting of
    // an already-live match stays quiet by design).
    if (cycle % 5 == 1) {
      val now = System.currentTimeMillis() / 1000
      for (teamId in watched) {
        val next = fetchJson(
          "https://api.sofascore1.com/api/v1/team/$teamId/events/next/0"
        ) ?: continue
        val events = ScoreNotifyLogic.parseEvents(next)
        val merged = previous.toMutableMap()
        events.forEach { if (it.id !in merged) merged[it.id] = it }
        previous = merged
        val teamFollows = ScoreFollowStore.teamFollowIds(payload)
        val matchFollows = ScoreFollowStore.watchedMatchIds(payload)
        val soon = events.firstOrNull {
          it.statusType == "notstarted" && it.startTimestamp - now in 0..7200
            && (it.id in matchFollows || teamId in teamFollows)
        } ?: continue
        if (soon.id in lineupAlerted) continue
        if (!ScoreFollowStore.notifyEnabled(payload, "lineup")) continue
        val lineups = fetchJson(
          "https://api.sofascore1.com/api/v1/event/${soon.id}/lineups"
        ) ?: continue
        val confirmed = lineups.optBoolean("confirmed", false)
        if (ScoreNotifyLogic.lineupDue(soon, confirmed, lineupAlerted, now)) {
          lineupAlerted.add(soon.id)
          postAlert(
            ScoreNotifyLogic.Alert(
              "lineup", soon.id, "Lineups confirmed",
              "${soon.homeName} vs ${soon.awayName}",
            )
          )
        }
      }
    }
  }

  private fun ensureChannels() {
    if (Build.VERSION.SDK_INT < 26) return
    val manager = getSystemService(NotificationManager::class.java) ?: return
    manager.createNotificationChannel(
      NotificationChannel(CHANNEL_QUIET, "Favourite teams", NotificationManager.IMPORTANCE_LOW)
    )
    manager.createNotificationChannel(
      NotificationChannel(CHANNEL_ALERTS, "Match alerts", NotificationManager.IMPORTANCE_HIGH)
    )
  }

  private fun postAlert(alert: ScoreNotifyLogic.Alert) {
    ensureChannels()
    val intent = Intent(this, MainActivity::class.java).apply {
      flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
      putExtra(EXTRA_SCORE_EVENT_ID, alert.eventId)
    }
    val pending = PendingIntent.getActivity(
      this, alert.eventId.toInt(), intent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )
    val note: Notification = NotificationCompat.Builder(this, CHANNEL_ALERTS)
      .setSmallIcon(R.drawable.ic_stat_vertextv)
      .setContentTitle(alert.title)
      .setContentText(alert.body)
      .setContentIntent(pending)
      .setAutoCancel(true)
      .setPriority(NotificationCompat.PRIORITY_HIGH)
      .build()
    val manager = getSystemService(NotificationManager::class.java) ?: return
    manager.notify((alert.eventId % 100000).toInt() + 1000, note)
  }

  companion object {
    const val CHANNEL_QUIET = "vertex_favourites"
    const val CHANNEL_ALERTS = "vertex_match_alerts"
    const val EXTRA_SCORE_EVENT_ID = "vertex_score_event_id"

    fun sync(context: Context) {
      val payload = ScoreFollowStore.load(context)
      val intent = Intent(context, ScoreNotifyService::class.java)
      if (ScoreFollowStore.watchedTeamIds(payload).isEmpty()) {
        context.stopService(intent)
      } else if (Build.VERSION.SDK_INT >= 26) {
        context.startForegroundService(intent)
      } else {
        context.startService(intent)
      }
    }
  }
}

class ScoreNotifyBootReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent?) {
    if (intent?.action == Intent.ACTION_BOOT_COMPLETED) {
      ScoreNotifyService.sync(context)
    }
  }
}
