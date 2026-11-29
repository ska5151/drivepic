package com.drivepic.app.ui.theme

import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.graphics.vector.addPathNodes
import androidx.compose.ui.unit.dp

/**
 * 프로토타입의 24×24 라인 아이콘을 그대로 옮긴 아이콘 세트.
 * 색은 `Icon(tint = …)` 로 칠하므로 여기서는 검정으로만 정의합니다.
 */
object PmIcons {

    private fun circle(cx: Float, cy: Float, r: Float) =
        "M${cx - r},${cy}A$r,$r 0 1,0 ${cx + r},${cy}A$r,$r 0 1,0 ${cx - r},${cy}Z"

    private fun rect(x: Float, y: Float, w: Float, h: Float, r: Float) =
        "M${x + r},${y}H${x + w - r}A$r,$r 0 0,1 ${x + w},${y + r}V${y + h - r}A$r,$r 0 0,1 ${x + w - r},${y + h}" +
            "H${x + r}A$r,$r 0 0,1 $x,${y + h - r}V${y + r}A$r,$r 0 0,1 ${x + r},${y}Z"

    private fun ellipse(cx: Float, cy: Float, rx: Float, ry: Float) =
        "M${cx - rx},${cy}A$rx,$ry 0 1,0 ${cx + rx},${cy}A$rx,$ry 0 1,0 ${cx - rx},${cy}Z"

    private fun stroke(name: String, width: Float, vararg paths: String, join: Boolean = true): ImageVector =
        ImageVector.Builder(name, 24.dp, 24.dp, 24f, 24f).apply {
            paths.forEach { d ->
                addPath(
                    pathData = addPathNodes(d),
                    stroke = SolidColor(Color.Black),
                    strokeLineWidth = width,
                    strokeLineCap = StrokeCap.Round,
                    strokeLineJoin = if (join) StrokeJoin.Round else StrokeJoin.Miter,
                )
            }
        }.build()

    private fun fill(name: String, vararg paths: String): ImageVector =
        ImageVector.Builder(name, 24.dp, 24.dp, 24f, 24f).apply {
            paths.forEach { d -> addPath(pathData = addPathNodes(d), fill = SolidColor(Color.Black)) }
        }.build()

    private const val FOLDER =
        "M3 7.5A2.5 2.5 0 0 1 5.5 5H9l2 2.2h7.5A2.5 2.5 0 0 1 21 9.7v7.8a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 17.5z"
    private const val CLOUD = "M7 18.5h10.5a4 4 0 0 0 .6-7.96A5.5 5.5 0 0 0 7.4 9.1 4.75 4.75 0 0 0 7 18.5z"
    private const val TRASH = "M4 7h16M9 7V4.5h6V7M6.5 7l1 12.5h9l1-12.5"
    private const val SPEAKER = "M4 9.5h3.5L12 5.5v13l-4.5-4H4z"

    val Back = stroke("back", 2.4f, "M15 18l-6-6 6-6")
    val ChevronRight = stroke("chevronRight", 2.4f, "M9 6l6 6-6 6")
    val ChevronDown = stroke("chevronDown", 2.4f, "M6 9l6 6 6-6")
    val Search = stroke("search", 2.2f, circle(11f, 11f, 7f), "M20 20l-3.5-3.5")
    val Sort = stroke("sort", 2.2f, "M4 7h16M7 12h10M10 17h4")
    val Close = stroke("close", 2.4f, "M17 7L7 17M7 7l10 10")
    val Folder = stroke("folder", 2.2f, FOLDER)
    val FolderPlus = stroke("folderPlus", 2.2f, FOLDER, "M12 11v5M9.5 13.5h5")
    val FolderMove = stroke("folderMove", 2.2f, FOLDER, "M10 13.5h6M13.5 11l2.5 2.5-2.5 2.5")
    val PhotoAdd = stroke("photoAdd", 2.2f, rect(3f, 4.5f, 18f, 15f, 3f), circle(9f, 10f, 1.8f), "M4 17l5-4.5 3.5 3 3-2.5 4.5 4")
    val Drive = stroke("drive", 2.2f, "M8.5 3.5h7l6 10.5-3.5 6H6L2.5 14z", "M8.5 3.5L15 14.5H2.5M15.5 3.5L9 14.5")
    val Shared = stroke(
        "shared", 2.2f,
        circle(9f, 8.5f, 3.2f), "M3 19c.6-3.3 3-5 6-5s5.4 1.7 6 5", circle(16.8f, 9.5f, 2.5f), "M16.5 14.2c2.4.2 4 1.7 4.5 4.3",
    )
    val Phone = stroke("phone", 2.2f, rect(6f, 2.5f, 12f, 19f, 2.6f), circle(12f, 10.5f, 2.6f), "M8.5 17.5l2.2-2.4 1.6 1.4 1.7-1.8 1.5 2.8z")
    val Lock = stroke("lock", 3f, rect(5f, 11f, 14f, 9.5f, 2.5f), "M8.5 11V8a3.5 3.5 0 0 1 7 0v3")
    val Check = stroke("check", 3.2f, "M5 12.5l4.5 4.5L19 7.5")
    val Plus = stroke("plus", 2.8f, "M12 5v14M5 12h14")
    val Info = stroke("info", 2.2f, circle(12f, 12f, 9f), "M12 16v-4M12 8h.01")
    val Download = stroke("download", 2.2f, "M12 4v11M7 10l5 5 5-5M5 20h14")
    val Share = stroke(
        "share", 2.2f,
        circle(18f, 5f, 2.6f), circle(6f, 12f, 2.6f), circle(18f, 19f, 2.6f), "M8.4 13.3l7.2 4.4M15.6 6.3l-7.2 4.4",
    )
    val Copy = stroke(
        "copy", 2.2f,
        rect(8.5f, 8.5f, 12f, 12f, 2.5f), "M15.5 5.5V5a1.5 1.5 0 0 0-1.5-1.5H5A1.5 1.5 0 0 0 3.5 5v9A1.5 1.5 0 0 0 5 15.5h.5",
    )
    val Edit = stroke("edit", 2.2f, "M4 20h4L19 9l-4-4L4 16z", "M13.5 6.5l4 4")
    val Trash = stroke("trash", 2.2f, TRASH)
    val TrashLines = stroke("trashLines", 2.2f, TRASH, "M10 11v5M14 11v5")
    val Grid = stroke(
        "grid", 2.2f,
        rect(4f, 4f, 7f, 7f, 2f), rect(13f, 4f, 7f, 7f, 2f), rect(4f, 13f, 7f, 7f, 2f), rect(13f, 13f, 7f, 7f, 2f),
    )
    val Cloud = stroke("cloud", 2.2f, CLOUD)
    val CloudUpload = stroke("cloudUpload", 2.2f, CLOUD, "M12 16v-5.5M9.6 12.8L12 10.4l2.4 2.4")
    val CloudWarn = stroke("cloudWarn", 2.2f, CLOUD, "M12 11v3M12 16.5h.01")
    val Logout = stroke("logout", 2.2f, "M14 4h4.5A1.5 1.5 0 0 1 20 5.5v13a1.5 1.5 0 0 1-1.5 1.5H14M10 8l-4 4 4 4M6 12h10")
    val Warn = stroke("warn", 2.2f, "M12 3.5l9.5 16.5h-19z", "M12 10v4.5M12 17.5h.01")
    /** 전체 화면(네 모서리로 펼치기). */
    val Fullscreen = stroke("fullscreen", 2.2f, "M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5")
    val Album = stroke("album", 2.2f, rect(3.5f, 4f, 17f, 16f, 3f), "M3.5 9h17")

    val Play = fill("play", "M6 4v16l14-8z")
    val PlayBig = fill("playBig", "M7 4.5v15l13-7.5z")
    val Pause = fill("pause", rect(6f, 5f, 4f, 14f, 1.2f), rect(14f, 5f, 4f, 14f, 1.2f))
    val More = fill("more", circle(5.5f, 12f, 2f), circle(12f, 12f, 2f), circle(18.5f, 12f, 2f))
    /** 지도 핀(지도 앨범). */
    // 커플 기능
    val Heart = fill(
        "heart",
        "M12 20.5s-7.6-4.6-9.4-9.5C1.4 7.6 3.6 4.5 7 4.5c2 0 3.7 1.1 5 2.9 1.3-1.8 3-2.9 5-2.9 3.4 0 5.6 3.1 4.4 6.5-1.8 4.9-9.4 9.5-9.4 9.5z",
    )
    val HeartLine = stroke(
        "heartLine",
        2.2f,
        "M12 20.5s-7.6-4.6-9.4-9.5C1.4 7.6 3.6 4.5 7 4.5c2 0 3.7 1.1 5 2.9 1.3-1.8 3-2.9 5-2.9 3.4 0 5.6 3.1 4.4 6.5-1.8 4.9-9.4 9.5-9.4 9.5z",
    )
    /** 말풍선(사진 댓글). */
    val Chat = stroke("chat", 2.2f, "M6 5h12a3 3 0 0 1 3 3v6.5a3 3 0 0 1-3 3h-6.5L7 21v-3.5H6a3 3 0 0 1-3-3V8a3 3 0 0 1 3-3z")
    /** 대화 보내기(종이비행기). */
    val Send = stroke("send", 2.2f, "M21 3L10.5 13.5", "M21 3l-6.5 18-4-7.5L3 9.5z")
    val Reply = stroke("reply", 2.2f, "M9 14L4 9l5-5", "M4 9h10.5A5.5 5.5 0 0 1 20 14.5V19")
    val Calendar = stroke("calendar", 2.2f, rect(3.5f, 5f, 17f, 15.5f, 3f), "M3.5 10h17M8 3v4M16 3v4")
    val Cake = stroke("cake", 2.2f, rect(4f, 11f, 16f, 9f, 2.5f), "M4 15c2 1.5 4 1.5 5.3 0s4 1.5 5.4 0 4 1.5 5.3 0M12 11V7.5M12 4.5v.5")
    val UserPlus = stroke("userPlus", 2.2f, circle(10f, 8f, 3.8f), "M3.5 20c.8-3.6 3.4-5.5 6.5-5.5s5.7 1.9 6.5 5.5M18.5 8v6M15.5 11h6")
    /** 설정(톱니바퀴). */
    val Settings = stroke(
        "settings",
        2f,
        circle(12f, 12f, 3f),
        "M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 " +
            "1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 " +
            "2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9 " +
            "1.65 1.65 0 0 0 4.27 7.18l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3" +
            "a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06" +
            "a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z",
    )
    val MapPin = stroke("mapPin", 2.2f, "M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0C18.5 15.4 12 21 12 21z", circle(12f, 10f, 2.4f))

    /** 우리봄 벚꽃(꽃잎 다섯 장). 예전 강아지 발바닥 자리에 씁니다. */
    val Blossom = fill(
        "blossom",
        "M12,9.8 C7.4,7.94 7.17,1.9 10.39,0.5 L12,1.99 L13.61,0.5 C16.83,1.9 16.6,7.94 12,9.8 Z M14.47,11.6 C14.82,6.65 20.5,4.56 22.82,7.19 L21.9,9.18 L23.82,10.25 C23.48,13.75 17.66,15.4 14.47,11.6 Z M13.53,14.5 C18.34,13.3 22.08,18.06 20.3,21.08 L18.12,20.82 L17.69,22.97 C14.27,23.74 10.9,18.71 13.53,14.5 Z M10.47,14.5 C13.1,18.71 9.73,23.74 6.31,22.97 L5.88,20.82 L3.7,21.08 C1.92,18.06 5.66,13.3 10.47,14.5 Z M9.53,11.6 C6.34,15.4 0.52,13.75 0.18,10.25 L2.1,9.18 L1.18,7.19 C3.5,4.56 9.18,6.65 9.53,11.6 Z",
    )

    val Muted: ImageVector = ImageVector.Builder("muted", 24.dp, 24.dp, 24f, 24f).apply {
        addPath(addPathNodes(SPEAKER), fill = SolidColor(Color.Black))
        addPath(
            addPathNodes("M16 9.5l5 5M21 9.5l-5 5"), stroke = SolidColor(Color.Black), strokeLineWidth = 2.2f,
            strokeLineCap = StrokeCap.Round, strokeLineJoin = StrokeJoin.Round,
        )
    }.build()

    val SoundOn: ImageVector = ImageVector.Builder("soundOn", 24.dp, 24.dp, 24f, 24f).apply {
        addPath(addPathNodes(SPEAKER), fill = SolidColor(Color.Black))
        addPath(
            addPathNodes("M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"), stroke = SolidColor(Color.Black),
            strokeLineWidth = 2.2f, strokeLineCap = StrokeCap.Round, strokeLineJoin = StrokeJoin.Round,
        )
    }.build()
}
