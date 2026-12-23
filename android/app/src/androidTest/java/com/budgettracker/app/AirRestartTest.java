package com.budgettracker.app;

import android.app.Instrumentation;
import android.content.Context;
import android.content.Intent;
import androidx.test.platform.app.InstrumentationRegistry;
import androidx.test.runner.lifecycle.ActivityLifecycleMonitorRegistry;
import androidx.test.runner.lifecycle.Stage;
import com.getcapacitor.JSObject;
import com.getcapacitor.PluginCall;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.Test;
import static org.junit.Assert.*;

public class AirRestartTest {
    // Only run with a signed fixture in a disposable debug emulator.
    @Test public void restartPending() throws Exception {
        if (!"restart.bt".equals(InstrumentationRegistry.getArguments().getString("fixture"))) return;
        Instrumentation runner=InstrumentationRegistry.getInstrumentation();
        Context context=runner.getTargetContext();
        assertTrue(BuildConfig.DEBUG);
        Intent intent=new Intent(context,MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        MainActivity first=(MainActivity)runner.startActivitySync(intent);
        byte[] bytes=AirUpdates.read(runner.getContext().getAssets().open("restart.bt"));
        assertTrue(AirUpdates.stage(context,bytes));
        AtomicReference<String> result=new AtomicReference<>();
        for(String version:new String[]{"1.18.0","1.18.2"}){
            JSObject options=new JSObject();
            options.put("version",version);
            runner.runOnMainSync(()->{
                AirUpdates air=(AirUpdates)first.getBridge().getPlugin("AirUpdates").getInstance();
                air.restart(new PluginCall(null,"AirUpdates","-1","restart",options){
                    @Override public void resolve(){ result.set("accepted"); }
                    @Override public void reject(String reason){ result.set("rejected"); }
                });
            });
            assertEquals(version.equals("1.18.0")?"rejected":"accepted",result.getAndSet(null));
        }
        AtomicReference<MainActivity> next=new AtomicReference<>();
        for(int i=0;i<150;i++){
            runner.runOnMainSync(()->{
                for(android.app.Activity a:ActivityLifecycleMonitorRegistry.getInstance().getActivitiesInStage(Stage.RESUMED))
                    if(a instanceof MainActivity && a!=first) next.set((MainActivity)a);
            });
            if(next.get()!=null && !context.getSharedPreferences("air11",0).getBoolean("trial",false)) break;
            Thread.sleep(200);
        }
        assertNotNull(next.get());
        assertEquals("1.18.2",next.get().airVersion);
        assertFalse(context.getSharedPreferences("air11",0).getBoolean("trial",false));
        assertFalse(context.getSharedPreferences("air11",0).contains("pending"));
    }
}
