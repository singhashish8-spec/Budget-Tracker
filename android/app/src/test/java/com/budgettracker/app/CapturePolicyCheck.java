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
        assert CapturePolicy.available().size()==38;
        for(java.util.Map.Entry<String,String> source:CapturePolicy.SOURCES.entrySet()){
            String pkg=source.getKey(), name=source.getValue();
            assert !CapturePolicy.allowed(pkg,Collections.emptySet());
            assert CapturePolicy.allowed(pkg,Collections.singleton(name));
            assert !CapturePolicy.accepts(pkg,"OTP 123456 subscription renewed ₹100");
            assert !CapturePolicy.accepts(pkg,"Watch a new episode today");
            if(CapturePolicy.SHOPS.contains(name))assert CapturePolicy.accepts(pkg,"Order AB1234 confirmed ₹125"):name;
            else if(!CapturePolicy.PAYMENTS.contains(name))assert CapturePolicy.accepts(pkg,name+" monthly subscription renewed ₹125"):name;
        }
        String amazon=CapturePolicy.AMAZON;
        assert CapturePolicy.source(amazon,"Order placed ₹125").equals("Amazon");
        assert CapturePolicy.source(amazon,"Prime membership renewed ₹125").equals("Amazon Prime");
        assert CapturePolicy.source(amazon,"Paid ₹125 via UPI").equals("Amazon Pay");
        assert !CapturePolicy.accepts("com.netflix.mediaclient","Subscription offer ₹99");
        assert !CapturePolicy.accepts("com.google.android.youtube","Subscription renewed ₹125");
        assert CapturePolicy.accepts("com.storymatrix.drama","Coins purchased ₹89");
        assert !CapturePolicy.active(0,CapturePolicy.TTL);
        assert CapturePolicy.active(1,CapturePolicy.TTL);
        System.out.println("Capture policy checks passed");
    }
}
