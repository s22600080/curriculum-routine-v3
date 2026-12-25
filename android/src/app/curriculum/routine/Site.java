package app.curriculum.routine;

import android.content.res.AssetManager;
import android.net.Uri;
import android.webkit.WebResourceResponse;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.util.Map;

/** 화면 파일은 앱 안에서 꺼내 주고, 학습 기록(/api)만 서버로 보낸다. */
final class Site {
    static final String ORIGIN = BuildConfig.ORIGIN;
    private static final Uri HOME = Uri.parse(ORIGIN);
    private static final Map<String, String> TYPES = Map.of(
            "html", "text/html", "js", "text/javascript", "css", "text/css", "txt", "text/plain", "json", "application/json",
            "png", "image/png", "ico", "image/x-icon", "svg", "image/svg+xml", "woff2", "font/woff2", "webmanifest", "application/manifest+json");

    static boolean mine(Uri u) {
        return u != null && HOME.getScheme().equals(u.getScheme()) && HOME.getAuthority().equals(u.getAuthority());
    }

    /** null이면 WebView가 직접 서버에 묻는다 */
    static WebResourceResponse get(AssetManager assets, Uri u) {
        String path = u.getPath() == null ? "/" : u.getPath();
        if (mine(u) && path.startsWith("/api/")) return null;
        if (mine(u)) {
            String p = file(path);
            try {
                return reply(200, "OK", p, assets.open(p));
            } catch (IOException e) {
                // 아래에서 404
            }
        }
        return reply(404, "Not Found", "x.txt", new ByteArrayInputStream(new byte[0]));
    }

    /** 주소를 파일 이름으로: / → index.html */
    static String file(String path) {
        String p = path.replaceAll("^/+", "");
        if (p.isEmpty() || p.endsWith("/")) return p + "index.html";
        return p.substring(p.lastIndexOf('/') + 1).contains(".") ? p : p + "/index.html";
    }

    private static WebResourceResponse reply(int code, String word, String name, java.io.InputStream in) {
        String type = TYPES.getOrDefault(name.substring(name.lastIndexOf('.') + 1), "application/octet-stream");
        boolean text = type.startsWith("text/") || type.contains("json");
        return new WebResourceResponse(type, text ? "utf-8" : null, code, word, Map.of("Cache-Control", "no-cache"), in);
    }

    private Site() {}
}
