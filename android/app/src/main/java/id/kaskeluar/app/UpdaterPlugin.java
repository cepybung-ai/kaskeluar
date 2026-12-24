package id.kaskeluar.app;

import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import androidx.core.content.FileProvider;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;

@CapacitorPlugin(name = "Updater")
public class UpdaterPlugin extends Plugin {
  @PluginMethod
  public void installUpdate(PluginCall call) {
    final String url = call.getString("url");
    if (url == null || url.trim().isEmpty()) {
      call.reject("URL pembaruan tidak ada.");
      return;
    }

    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      if (!getActivity().getPackageManager().canRequestPackageInstalls()) {
        Intent settings = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES);
        settings.setData(Uri.parse("package:" + getActivity().getPackageName()));
        getActivity().startActivity(settings);
        call.reject("Izin pasang aplikasi dari sumber tidak dikenal diperlukan. Aktifkan lalu coba lagi.");
        return;
      }
    }

    new Thread(() -> {
      HttpURLConnection connection = null;
      try {
        File apkFile = new File(getActivity().getCacheDir(), "kaskeluar-update.apk");
        if (apkFile.exists()) {
          apkFile.delete();
        }

        URL downloadUrl = new URL(url);
        connection = (HttpURLConnection) downloadUrl.openConnection();
        connection.setInstanceFollowRedirects(true);
        connection.setRequestProperty("User-Agent", "KasKeluar-Updater");
        connection.setConnectTimeout(20000);
        connection.setReadTimeout(120000);

        int code = connection.getResponseCode();
        int redirects = 0;
        while ((code == HttpURLConnection.HTTP_MOVED_TEMP || code == HttpURLConnection.HTTP_MOVED_PERM
            || code == HttpURLConnection.HTTP_SEE_OTHER) && redirects < 5) {
          String location = connection.getHeaderField("Location");
          if (location == null || location.trim().isEmpty()) {
            throw new Exception("Server tidak memberikan alamat tujuan pengalihan.");
          }
          connection.disconnect();
          connection = (HttpURLConnection) new URL(location).openConnection();
          connection.setInstanceFollowRedirects(true);
          connection.setRequestProperty("User-Agent", "KasKeluar-Updater");
          connection.setConnectTimeout(20000);
          connection.setReadTimeout(120000);
          code = connection.getResponseCode();
          redirects += 1;
        }

        if (code != HttpURLConnection.HTTP_OK) {
          throw new Exception("Server mengembalikan HTTP " + code);
        }

        try (InputStream input = connection.getInputStream();
             FileOutputStream output = new FileOutputStream(apkFile)) {
          byte[] buffer = new byte[8192];
          int read;
          while ((read = input.read(buffer)) != -1) {
            output.write(buffer, 0, read);
          }
          output.flush();
        }

        if (!apkFile.exists() || apkFile.length() < 1024) {
          throw new Exception("Berkas pembaruan kosong atau tidak lengkap.");
        }

        // Pastikan berkas yang diunduh benar-benar APK (ZIP), bukan halaman error HTML.
        try (java.io.FileInputStream check = new java.io.FileInputStream(apkFile)) {
          byte[] magic = new byte[2];
          if (check.read(magic) != 2 || magic[0] != 0x50 || magic[1] != 0x4B) {
            apkFile.delete();
            throw new Exception("Berkas pembaruan bukan APK yang valid.");
          }
        }

        getActivity().runOnUiThread(() -> {
          try {
            Uri apkUri = FileProvider.getUriForFile(
                getActivity(),
                getActivity().getPackageName() + ".fileprovider",
                apkFile
            );
            Intent installIntent = new Intent(Intent.ACTION_VIEW);
            installIntent.setDataAndType(apkUri, "application/vnd.android.package-archive");
            installIntent.setFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
            getActivity().startActivity(installIntent);
            call.resolve();
          } catch (Exception error) {
            call.reject("Gagal membuka pemasang: " + error.getMessage());
          }
        });
      } catch (Exception error) {
        call.reject("Gagal mengunduh pembaruan: " + error.getMessage());
      } finally {
        if (connection != null) {
          connection.disconnect();
        }
      }
    }).start();
  }
}
