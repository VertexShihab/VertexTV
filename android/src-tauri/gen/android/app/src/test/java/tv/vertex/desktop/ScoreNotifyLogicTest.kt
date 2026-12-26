package tv.vertex.desktop

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class ScoreNotifyLogicTest {
  private fun ev(score: Int, status: String) = ScoreNotifyLogic.EventState(
    id = 1, homeId = 2817, awayId = 2829,
    homeName = "FC Barcelona", awayName = "Real Madrid",
    homeScore = score, awayScore = 0, statusType = status,
    startTimestamp = 1000,
  )

  @Test fun goalAlerts() {
    val alerts = ScoreNotifyLogic.diff(
      mapOf(1L to ev(0, "inprogress")), listOf(ev(1, "inprogress")),
      setOf(2817L), goalOn = true, startOn = true,
    )
    assertEquals(1, alerts.size)
    assertEquals("goal", alerts[0].kind)
  }

  @Test fun startAlertsAndFirstSightingQuiet() {
    val start = ScoreNotifyLogic.diff(
      mapOf(1L to ev(0, "notstarted")), listOf(ev(0, "inprogress")),
      setOf(2817L), goalOn = true, startOn = true,
    )
    assertEquals("start", start[0].kind)
    val first = ScoreNotifyLogic.diff(
      emptyMap(), listOf(ev(2, "inprogress")),
      setOf(2817L), goalOn = true, startOn = true,
    )
    assertTrue(first.isEmpty())
  }

  @Test fun lineupDueWindow() {
    assertTrue(ScoreNotifyLogic.lineupDue(ev(0, "notstarted"), true, emptySet(), 500))
  }
}
