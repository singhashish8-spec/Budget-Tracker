package com.budgettracker.app;

import android.content.*;
import android.content.pm.PackageManager;
import android.os.Handler;
import android.os.Looper;
import com.getcapacitor.*;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.*;
import java.net.*;
import java.security.PublicKey;
import java.security.cert.CertificateFactory;
import java.util.concurrent.*;
import javax.net.ssl.HttpsURLConnection;

@CapacitorPlugin(name="AirUpdates")
public final class AirUpdates extends Plugin {
    private static final String URL_PATH="https://raw.githubusercontent.com/singhashish8-spec/Budget-Tracker/air-android-11/current.bt";
    private static final ExecutorService IO=Executors.newSingleThreadExecutor();
    private static SharedPreferences prefs(Context c){return c.getSharedPreferences("air11",0);}
    private static File root(Context c){return new File(c.getNoBackupFilesDir(),"air11");}
    private static File payload(Context c,long seq){return new File(root(c),seq+".bt");}
    private static PublicKey key(Context c) throws Exception {
        android.content.pm.Signature[] certs=c.getPackageManager().getPackageInfo(c.getPackageName(),PackageManager.GET_SIGNATURES).signatures;
        if(certs.length!=1)throw new IOException();
        return CertificateFactory.getInstance("X.509").generateCertificate(new ByteArrayInputStream(certs[0].toByteArray())).getPublicKey();
    }
    static byte[] read(InputStream source) throws Exception {
        try(InputStream in=source;ByteArrayOutputStream out=new ByteArrayOutputStream()){
            byte[] buf=new byte[16384];
            int n;
            while((n=in.read(buf))!=-1){
                if(out.size()+n>AirPackage.MAX)throw new IOException();
                out.write(buf,0,n);
            }
            return out.toByteArray();
        }
    }
    private static void clear(File dir){
        File[] children=dir.listFiles();
        if(children!=null)for(File child:children) clear(child);
        dir.delete();
    }
    private static void save(SharedPreferences.Editor e) throws IOException {
        if(!e.commit())throw new IOException("Storage unavailable");
    }
    static synchronized void fallback(Context c,String why) {
        prefs(c).edit().remove("pending").remove("active").remove("trial").putString("reason",why).commit();
    }
    // Only called during creation of a new native host. Never hot-swap an open ledger.
    static synchronized File boot(MainActivity activity){
        SharedPreferences p=prefs(activity);
        long seq=p.getLong("pending",p.getLong("active",0));
        if(seq>0 && seq<=BuildConfig.EMBEDDED_SEQUENCE){
            fallback(activity,"New built-in version selected.");
            return null;
        }
        if(p.getBoolean("trial",false)){
            fallback(activity,"Previous launch interrupted. Embedded version restored.");
            return null;
        }
        if(seq==0)return null;
        try {
            AirPackage pkg=AirPackage.verify(read(new FileInputStream(payload(activity,seq))),key(activity),System.currentTimeMillis(),false);
            if(pkg.sequence!=seq||seq!=p.getLong("highest",0))throw new IOException();
            File web=new File(root(activity),"running");
            clear(web);
            pkg.extract(web);
            save(p.edit().putBoolean("trial",true).putLong("active",seq).remove("pending"));
            activity.airVersion=pkg.version;
            new Handler(Looper.getMainLooper()).postDelayed(()->{
                if(!activity.isDestroyed()&&!activity.isFinishing()&&p.getBoolean("trial",false)){
                    fallback(activity,"Startup timed out. Embedded version restored.");
                    activity.recreate();
                }
            },45000);
            return web;
        }catch(Exception e){
            fallback(activity,"Web package unreadable. Embedded version restored.");
            return null;
        }
    }
    static synchronized boolean stage(Context c,byte[] bytes) throws Exception {
        AirPackage pkg=AirPackage.verify(bytes,key(c),System.currentTimeMillis(),true);
        SharedPreferences p=prefs(c);
        if(pkg.sequence<=Math.max(BuildConfig.EMBEDDED_SEQUENCE,p.getLong("highest",AirPackage.FLOOR)))return false;
        File dir=root(c);
        if(!dir.exists()&&!dir.mkdirs())throw new IOException();
        if(dir.getUsableSpace()<64L*1024*1024)throw new IOException();
        File check=new File(dir,"validate");
        clear(check);
        try { pkg.extract(check); } finally {clear(check);}
        File next=payload(c,pkg.sequence);
        try(FileOutputStream output=new FileOutputStream(next)){
            output.write(bytes);
            output.getFD().sync();
        }
        save(p.edit().putLong("highest",pkg.sequence).putLong("pending",pkg.sequence).putString("nextVersion",pkg.version));
        return true;
    }
    @PluginMethod public void ready(PluginCall call){
        MainActivity a=(MainActivity)getActivity();
        if(!a.airVersion.equals(call.getString("version")) || !Integer.valueOf(14).equals(call.getInt("schema"))){
            call.reject("Version mismatch");return;
        }
        SharedPreferences p=prefs(a);
        if(p.getBoolean("trial",false))p.edit().remove("trial").remove("reason").commit();
        call.resolve();
    }
    @PluginMethod public void status(PluginCall call){
        MainActivity a=(MainActivity)getActivity();
        SharedPreferences p=prefs(a);
        JSObject result=new JSObject();
        result.put("version",a.airVersion);
        result.put("restartSupported",true);
        result.put("highest",Math.max(BuildConfig.EMBEDDED_SEQUENCE,p.getLong("highest",AirPackage.FLOOR)));
        result.put("embedded",BuildConfig.EMBEDDED_WEB);
        result.put("reason",p.getString("reason",""));
        result.put("next",p.contains("pending")?p.getString("nextVersion",""):"");
        result.put("freeMB",a.getFilesDir().getUsableSpace()/1048576);
        result.put("checked",p.getLong("checked",0));
        call.resolve(result);
    }
    @PluginMethod public void restore(PluginCall call){
        MainActivity a=(MainActivity)getActivity();
        fallback(a,"Embedded version selected.");
        call.resolve();
        a.runOnUiThread(a::recreate);
    }
    @PluginMethod public void restart(PluginCall call){
        MainActivity a=(MainActivity)getActivity();
        a.runOnUiThread(()->{
            SharedPreferences p=prefs(a);
            if(a.isFinishing() || a.isDestroyed() || !p.contains("pending") ||
                    !p.getString("nextVersion","").equals(call.getString("version"))){
                call.reject("No matching update ready");
                return;
            }
            // Re-enter the normal verified boot path, including trial and rollback.
            call.resolve();
            a.recreate();
        });
    }
    @PluginMethod public void check(PluginCall call){
        String expected=call.getString("version");
        String digest=call.getString("sha256");
        if(expected==null || digest==null || !digest.matches("[0-9a-f]{64}")){
            call.reject("Check for updates first"); return;
        }
        Context c=getContext();
        IO.execute(()->{
            HttpsURLConnection conn=null;
            try {
                conn=(HttpsURLConnection)new URL(URL_PATH).openConnection();
                conn.setInstanceFollowRedirects(false);
                conn.setConnectTimeout(8000);
                conn.setReadTimeout(12000);
                conn.setUseCaches(false);
                int code=conn.getResponseCode();
                boolean updated=false;
                if(code==200){
                    byte[] bytes=read(conn.getInputStream());
                    AirPackage.checkSelection(bytes,expected,digest,key(c),System.currentTimeMillis());
                    updated=stage(c,bytes);
                }
                else if(code!=404)throw new IOException();
                prefs(c).edit().putLong("checked",System.currentTimeMillis()).apply();
                JSObject result=new JSObject();
                result.put("updated",updated);
                result.put("empty",code==404);
                call.resolve(result);
            }catch(Exception e){call.reject("Could not fetch or verify this update. Current version retained.");}
            finally {if(conn!=null)conn.disconnect();}
        });
    }
}
