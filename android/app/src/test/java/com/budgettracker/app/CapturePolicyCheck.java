package com.budgettracker.app;

import java.util.Collections;

public class CapturePolicyCheck {
    public static void main(String[] args) {
        String phone="com.phonepe.app";
        assert !CapturePolicy.allowed(phone,Collections.emptySet());
        assert CapturePolicy.allowed(phone,Collections.singleton("PhonePe"));
        assert !CapturePolicy.allowed(phone+".fake",Collections.singleton("PhonePe"));
        assert !CapturePolicy.allowed("net.one97.paytm",Collections.singleton("PhonePe"));
        assert CapturePolicy.accepts(phone,"Paid ₹800 via UPI");
        for (String blocked:new String[]{"OTP","verification","one-time","PIN","pending","order","failed","request"})
            assert !CapturePolicy.accepts(phone,blocked+" Paid INR 200 via UPI");
        assert !CapturePolicy.accepts("in.amazon.mShop.android.shopping","Paid Rs. 50");
        assert CapturePolicy.accepts("com.zeptoconsumerapp","Your order ZX1234 is confirmed");
        assert !CapturePolicy.accepts("com.zeptoconsumerapp","Order delivered OTP 1234");
        assert CapturePolicy.accepts("com.android.vending","DramaBox subscription renewed");
        assert !CapturePolicy.accepts("com.android.vending","Try a new game");
        assert !CapturePolicy.active(0,CapturePolicy.TTL);
        assert CapturePolicy.active(1,CapturePolicy.TTL);
        System.out.println("Capture policy checks passed");
    }
}
