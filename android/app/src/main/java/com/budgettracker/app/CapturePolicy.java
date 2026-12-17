package com.budgettracker.app;

import java.util.*;
import java.util.regex.Pattern;

final class CapturePolicy {
    static final int LIMIT = 300;
    static final long TTL = 7L * 86400000;
    static final Map<String,String> SOURCES;
    static {
        Map<String,String> map = new LinkedHashMap<>();
        map.put("in.org.npci.upiapp","BHIM");
        map.put("com.google.android.apps.nbu.paisa.user","Google Pay");
        map.put("com.phonepe.app","PhonePe");
        map.put("net.one97.paytm","Paytm");
        map.put("in.amazon.mShop.android.shopping","Amazon Pay");
        map.put("com.google.android.apps.messaging","Google Messages");
        SOURCES = Collections.unmodifiableMap(map);
    }
    private static final Pattern BLOCK = Pattern.compile(
        "(?i)\\b(otp|pin|password|passcode|verification|code|failed|pending|declined|request|offer|reward|cashback|order|delivery|mandate)\\b|one[ -]?time");
    private static final Pattern MONEY = Pattern.compile("(?i)(₹|Rs\\.?|INR)\\s*[0-9]");
    private static final Pattern STATUS = Pattern.compile("(?i)\\b(sent|paid|received|credited|debited|spent|transferred)\\b");
    static boolean allowed(String pkg, Set<String> enabled) {
        return SOURCES.containsKey(pkg) && enabled.contains(SOURCES.get(pkg));
    }
    static boolean accepts(String pkg, String text) {
        return SOURCES.containsKey(pkg) && text.length() <= 1024 && !BLOCK.matcher(text).find()
            && MONEY.matcher(text).find() && STATUS.matcher(text).find()
            && (!"Amazon Pay".equals(SOURCES.get(pkg)) || text.toUpperCase(Locale.ROOT).contains("UPI"));
    }
    static boolean active(long time, long now) {
        return time > now - TTL && time <= now + 60000;
    }
}
