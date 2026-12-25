package app.curriculum.routine;

import android.content.Context;
import android.content.SharedPreferences;
import android.graphics.Color;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** 화면(웹)이 마지막으로 알려 준 일정. 앱이 꺼져 있어도 위젯과 알림은 이것만 보고 움직인다. */
final class Plan {
    static final class Slot {
        String id, title, status;
        LocalDate day;
        int start, dur, color;

        boolean open() {
            return "PLANNED".equals(status);
        }

        String time() {
            return String.format(java.util.Locale.ROOT, "%02d:%02d", start / 60 % 24, start % 60);
        }

        /** 04시에 하루가 바뀌므로 새벽 0~4시 일정은 날짜상 다음 날이다. 일정은 06시 이후에만 놓여 여기서는 그대로 쓴다. */
        long at() {
            return day.atStartOfDay().plusMinutes(start).atZone(ZoneId.systemDefault()).toInstant().toEpochMilli();
        }
    }

    final List<Slot> slots = new ArrayList<>();
    String runId = "", runTitle = "";
    long runEnd;

    static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences("routine", Context.MODE_PRIVATE);
    }

    static Plan read(Context c) {
        Plan p = new Plan();
        try {
            JSONObject o = new JSONObject(prefs(c).getString("sync", "{}"));
            JSONArray list = o.optJSONArray("slots");
            for (int i = 0; list != null && i < list.length(); i++) {
                JSONObject s = list.getJSONObject(i);
                Slot x = new Slot();
                x.id = s.getString("id");
                x.title = s.getString("title");
                x.status = s.getString("status");
                x.day = LocalDate.parse(s.getString("day"));
                x.start = s.getInt("start");
                x.dur = s.getInt("dur");
                try {
                    x.color = Color.parseColor(s.optString("color"));
                } catch (RuntimeException e) {
                    x.color = 0xFF7958CC;
                }
                p.slots.add(x);
            }
            JSONObject run = o.optJSONObject("session");
            if (run != null) {
                p.runId = run.getString("id");
                p.runTitle = run.getString("title");
                p.runEnd = run.getLong("end");
            }
        } catch (JSONException | java.time.DateTimeException e) {
            // 읽지 못한 일정은 비운 채로 둔다. 앱을 열면 다시 채워진다.
        }
        return p;
    }

    /** 화면과 같은 규칙: 하루는 04시에 바뀐다 */
    static LocalDate today() {
        return LocalDateTime.now().minusHours(4).toLocalDate();
    }

    List<Slot> of(LocalDate day) {
        List<Slot> out = new ArrayList<>();
        for (Slot s : slots) if (s.day.equals(day)) out.add(s);
        return out;
    }
}
