package app.curriculum.routine;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;

/** 학습 시작 전 알림과 집중 타이머 알림 */
public class Alarms extends BroadcastReceiver {
    static final String SOON = "app.curriculum.routine.SOON", DONE = "app.curriculum.routine.DONE";
    private static final int N_SOON = 1, N_TIMER = 2, N_DONE = 3;
    private static final long MIN = 60_000L;

    @Override
    public void onReceive(Context c, Intent i) {
        if (SOON.equals(i.getAction())) soon(c, i.getStringExtra("id"));
        else if (DONE.equals(i.getAction())) done(c);
        refresh(c);
    }

    /** 일정이 바뀔 때마다 다시 맞춘다 */
    static void refresh(Context c) {
        Plan p = Plan.read(c);
        next(c, p);
        timer(c, p);
        Widget.refresh(c);
    }

    static boolean exact(Context c) {
        return Build.VERSION.SDK_INT < 31 || c.getSystemService(AlarmManager.class).canScheduleExactAlarms();
    }

    private static PendingIntent wake(Context c, String action, String id) {
        return PendingIntent.getBroadcast(c, 0, new Intent(c, Alarms.class).setAction(action).putExtra("id", id), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    /** 다음 학습 하나만 예약한다. 울리고 나면 그다음 것을 예약한다. */
    private static void next(Context c, Plan p) {
        AlarmManager am = c.getSystemService(AlarmManager.class);
        long now = System.currentTimeMillis();
        String told = Plan.prefs(c).getString("told", "");
        Plan.Slot best = null;
        if (Plan.prefs(c).getBoolean("on", false))
            for (Plan.Slot s : p.slots)
                if (s.open() && !s.id.equals(told) && !s.id.equals(p.runId) && s.at() - 5 * MIN > now && (best == null || s.at() < best.at())) best = s;
        if (best == null) {
            am.cancel(wake(c, SOON, ""));
            return;
        }
        // 정확한 알람을 쓰지 않는다: 시작 15분 전부터 5분 전 사이에 울린다
        am.setWindow(AlarmManager.RTC_WAKEUP, Math.max(now + 1000, best.at() - 15 * MIN), 10 * MIN, wake(c, SOON, best.id));
    }

    private static void soon(Context c, String id) {
        for (Plan.Slot s : Plan.read(c).slots) {
            if (!s.id.equals(id) || !s.open()) continue;
            Plan.prefs(c).edit().putString("told", id).apply();
            show(c, N_SOON, build(c, "soon", R.string.channel_soon, NotificationManager.IMPORTANCE_DEFAULT)
                    .setContentTitle(s.title).setContentText(s.time() + "에 시작해요 · " + s.dur + "분")
                    .setContentIntent(Widget.open(c, "?slot=" + Uri.encode(id), 2)).setAutoCancel(true).setTimeoutAfter(3 * 60 * MIN));
            return;
        }
    }

    private static void timer(Context c, Plan p) {
        AlarmManager am = c.getSystemService(AlarmManager.class);
        PendingIntent pi = wake(c, DONE, "");
        if (p.runId.isEmpty()) {
            am.cancel(pi);
            c.getSystemService(NotificationManager.class).cancel(N_TIMER);
            return;
        }
        if (p.runEnd > System.currentTimeMillis()) {
            if (exact(c)) am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, p.runEnd, pi);
            else am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, p.runEnd, pi);
        }
        show(c, N_TIMER, build(c, "timer", R.string.channel_timer, NotificationManager.IMPORTANCE_LOW)
                .setContentTitle(p.runTitle).setContentText("집중하는 중")
                .setWhen(p.runEnd).setShowWhen(true).setUsesChronometer(true).setChronometerCountDown(true)
                .setContentIntent(Widget.open(c, "?focus=1", 3)).setOngoing(true).setOnlyAlertOnce(true));
    }

    private static void done(Context c) {
        Plan p = Plan.read(c);
        // 화면을 보고 있으면 화면이 소리를 낸다. 그새 멈췄거나 끝냈으면 알리지 않는다.
        if (p.runId.isEmpty() || p.runEnd > System.currentTimeMillis() + 2000 || MainActivity.visible) return;
        show(c, N_DONE, build(c, "done", R.string.channel_done, NotificationManager.IMPORTANCE_HIGH)
                .setContentTitle("예정한 시간을 채웠어요").setContentText(p.runTitle + " · 눌러서 결과를 기록하세요")
                .setContentIntent(Widget.open(c, "?focus=1", 4)).setAutoCancel(true));
    }

    static void clear(Context c) {
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        nm.cancel(N_SOON);
        nm.cancel(N_DONE);
    }

    private static Notification.Builder build(Context c, String channel, int name, int importance) {
        c.getSystemService(NotificationManager.class).createNotificationChannel(new NotificationChannel(channel, c.getString(name), importance));
        return new Notification.Builder(c, channel).setSmallIcon(R.drawable.ic_mark).setColor(c.getColor(R.color.brand));
    }

    private static void show(Context c, int id, Notification.Builder n) {
        c.getSystemService(NotificationManager.class).notify(id, n.build());
    }
}
