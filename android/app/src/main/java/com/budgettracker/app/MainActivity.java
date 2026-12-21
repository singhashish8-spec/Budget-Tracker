package com.budgettracker.app;

import android.content.Intent;
import android.os.Bundle;

import com.getcapacitor.BridgeActivity;
import com.google.android.material.color.DynamicColors;

public class MainActivity extends BridgeActivity {
    String airVersion=BuildConfig.EMBEDDED_WEB;

    @Override protected void load() {
        java.io.File web=AirUpdates.boot(this);
        if(web!=null) bridgeBuilder.setServerPath(new com.getcapacitor.ServerPath(
            com.getcapacitor.ServerPath.PathType.BASE_PATH,web.getAbsolutePath()));
        super.load();
    }

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(AppIntegrationPlugin.class);
        registerPlugin(NativeToolsPlugin.class);
        registerPlugin(BillReader.class);
        registerPlugin(ShellPlugin.class);
        registerPlugin(AirUpdates.class);
        getSharedPreferences(com.getcapacitor.plugin.WebView.WEBVIEW_PREFS_NAME,0)
            .edit().remove(com.getcapacitor.plugin.WebView.CAP_SERVER_PATH).commit();
        super.onCreate(savedInstanceState);
        // Material You: tint the app's colours from the user's wallpaper on
        // Android 12+. A no-op on older versions or devices without it.
        DynamicColors.applyToActivityIfAvailable(this);
    }

    /**
     * The activity is singleTask, so a share arriving while the app is already
     * running is delivered here rather than through onCreate. Without this the
     * new intent is dropped and the shared bill silently never appears.
     */
    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
    }
}
