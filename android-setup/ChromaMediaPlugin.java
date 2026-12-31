package com.faizullah.chroma;

import android.Manifest;
import android.database.Cursor;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.media.MediaMetadataRetriever;
import android.os.Build;
import android.provider.MediaStore;
import android.util.Base64;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import java.io.ByteArrayOutputStream;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** Reads the phone's music list and cover art. Read-only: it never changes or deletes files. */
@CapacitorPlugin(
    name = "ChromaMedia",
    permissions = {
        @Permission(alias = "audio", strings = { "android.permission.READ_MEDIA_AUDIO" }),
        @Permission(alias = "storage", strings = { Manifest.permission.READ_EXTERNAL_STORAGE })
    }
)
public class ChromaMediaPlugin extends Plugin {
    private final ExecutorService pool = Executors.newFixedThreadPool(2);

    private String alias() {
        return Build.VERSION.SDK_INT >= 33 ? "audio" : "storage";
    }

    private void answer(PluginCall call) {
        JSObject r = new JSObject();
        r.put("granted", getPermissionState(alias()) == PermissionState.GRANTED);
        call.resolve(r);
    }

    @PluginMethod
    public void ensurePermission(PluginCall call) {
        if (getPermissionState(alias()) == PermissionState.GRANTED) answer(call);
        else requestPermissionForAlias(alias(), call, "permissionResult");
    }

    @PermissionCallback
    private void permissionResult(PluginCall call) {
        answer(call);
    }

    @PluginMethod
    public void getSongs(PluginCall call) {
        pool.execute(() -> {
            String[] cols = {
                MediaStore.Audio.Media._ID, MediaStore.Audio.Media.DATA, MediaStore.Audio.Media.TITLE,
                MediaStore.Audio.Media.ARTIST, MediaStore.Audio.Media.ALBUM, MediaStore.Audio.Media.DURATION,
                MediaStore.Audio.Media.SIZE, MediaStore.Audio.Media.YEAR, MediaStore.Audio.Media.TRACK,
                MediaStore.Audio.Media.DATE_ADDED
            };
            String where = MediaStore.Audio.Media.IS_MUSIC + " != 0 AND " + MediaStore.Audio.Media.DURATION + " > 20000";
            JSArray songs = new JSArray();
            try (Cursor c = getContext().getContentResolver().query(MediaStore.Audio.Media.EXTERNAL_CONTENT_URI, cols, where, null, null)) {
                while (c != null && c.moveToNext()) {
                    JSObject s = new JSObject();
                    s.put("id", c.getLong(0));
                    s.put("path", c.getString(1));
                    s.put("title", c.getString(2));
                    s.put("artist", c.getString(3));
                    s.put("album", c.getString(4));
                    s.put("duration", c.getLong(5));
                    s.put("size", c.getLong(6));
                    s.put("year", c.getInt(7));
                    s.put("track", c.getInt(8));
                    s.put("added", c.getLong(9));
                    songs.put(s);
                }
                JSObject r = new JSObject();
                r.put("songs", songs);
                call.resolve(r);
            } catch (Exception e) {
                call.reject("Could not read the music list", e);
            }
        });
    }

    @PluginMethod
    public void getCover(PluginCall call) {
        String path = call.getString("path", "");
        int size = call.getInt("size", 200);
        pool.execute(() -> {
            JSObject r = new JSObject();
            MediaMetadataRetriever mm = new MediaMetadataRetriever();
            try {
                mm.setDataSource(path);
                byte[] pic = mm.getEmbeddedPicture();
                if (pic != null) {
                    BitmapFactory.Options o = new BitmapFactory.Options();
                    o.inJustDecodeBounds = true;
                    BitmapFactory.decodeByteArray(pic, 0, pic.length, o);
                    o.inSampleSize = Math.max(1, Math.max(o.outWidth, o.outHeight) / size);
                    o.inJustDecodeBounds = false;
                    Bitmap b = BitmapFactory.decodeByteArray(pic, 0, pic.length, o);
                    if (b != null) {
                        ByteArrayOutputStream out = new ByteArrayOutputStream();
                        b.compress(Bitmap.CompressFormat.JPEG, 80, out);
                        b.recycle();
                        r.put("data", Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP));
                    }
                }
            } catch (Exception ignored) {
                // no cover art: the app shows its own placeholder
            } finally {
                try { mm.release(); } catch (Exception ignored) { }
            }
            call.resolve(r);
        });
    }
}
