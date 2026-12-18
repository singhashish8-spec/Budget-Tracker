package com.budgettracker.app;

import android.content.Context;
import androidx.test.platform.app.InstrumentationRegistry;
import org.junit.Test;
import static org.junit.Assert.*;

public class AirStageTest {
    @Test public void stage() throws Exception {
        Context target=InstrumentationRegistry.getInstrumentation().getTargetContext();
        String name=InstrumentationRegistry.getArguments().getString("fixture");
        if(name==null)return;
        byte[] data=AirUpdates.read(InstrumentationRegistry.getInstrumentation().getContext().getAssets().open(name));
        byte[] invalid=data.clone();
        invalid[invalid.length-1]^=1;
        try {AirUpdates.stage(target,invalid);fail("tampering accepted");}
        catch(java.security.SignatureException expected){}
        assertTrue(AirUpdates.stage(target,data));
        if ("prior.bt".equals(name)) {
            AirUpdates.fallback(target,"Embedded version selected.");
            android.content.SharedPreferences prefs=target.getSharedPreferences("air11",0);
            assertFalse(prefs.contains("pending"));
            assertFalse(prefs.contains("active"));
            assertEquals(1009001L,prefs.getLong("highest",0));
        }
        assertFalse(AirUpdates.stage(target,data));
    }
}
