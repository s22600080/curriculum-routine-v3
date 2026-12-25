package app.curriculum.routine;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.view.View;
import android.widget.RemoteViews;
import java.util.ArrayList;
import java.util.List;

public class Widget extends AppWidgetProvider {
    private static final int[] ROW = {R.id.row1, R.id.row2, R.id.row3}, DOT = {R.id.dot1, R.id.dot2, R.id.dot3},
            TITLE = {R.id.title1, R.id.title2, R.id.title3}, TIME = {R.id.time1, R.id.time2, R.id.time3};

    @Override
    public void onUpdate(Context c, AppWidgetManager m, int[] ids) {
        m.updateAppWidget(ids, draw(c));
    }

    static void refresh(Context c) {
        AppWidgetManager m = AppWidgetManager.getInstance(c);
        if (m == null) return; // 위젯이 없는 기기
        ComponentName me = new ComponentName(c, Widget.class);
        if (m.getAppWidgetIds(me).length > 0) m.updateAppWidget(me, draw(c));
    }

    private static RemoteViews draw(Context c) {
        List<Plan.Slot> today = Plan.read(c).of(Plan.today()), open = new ArrayList<>();
        int done = 0;
        for (Plan.Slot s : today) {
            if (s.open()) open.add(s);
            else if ("DONE".equals(s.status)) done++;
        }
        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.widget);
        v.setTextViewText(R.id.count, today.isEmpty() ? "" : open.size() > ROW.length ? done + " / " + today.size() + " · " + (open.size() - ROW.length) + "개 더" : done + " / " + today.size());
        v.setViewVisibility(R.id.empty, open.isEmpty() ? View.VISIBLE : View.GONE);
        v.setTextViewText(R.id.empty, today.isEmpty() ? c.getString(R.string.widget_empty) : "오늘 할 일을 다 했어요");
        for (int i = 0; i < ROW.length; i++) {
            if (i >= open.size()) {
                v.setViewVisibility(ROW[i], View.GONE);
                continue;
            }
            Plan.Slot s = open.get(i);
            v.setViewVisibility(ROW[i], View.VISIBLE);
            v.setInt(DOT[i], "setColorFilter", s.color);
            v.setTextViewText(TITLE[i], s.title);
            v.setTextViewText(TIME[i], s.time() + " · " + s.dur + "분");
            v.setOnClickPendingIntent(ROW[i], open(c, "?slot=" + Uri.encode(s.id), 10 + i));
        }
        v.setOnClickPendingIntent(android.R.id.background, open(c, "?view=today", 1));
        return v;
    }

    static PendingIntent open(Context c, String query, int code) {
        Intent i = new Intent(Intent.ACTION_VIEW, Uri.parse("routine:" + query), c, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        return PendingIntent.getActivity(c, code, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }
}
