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
        map.put("com.zeptoconsumerapp","Zepto");
        map.put("com.android.vending","Google Play");
        map.put("com.samsung.android.messaging","Samsung Messages");
        map.put("com.flipkart.android","Flipkart");
        map.put("com.grofers.customerapp","Blinkit");
        map.put("in.swiggy.android.instamart","Instamart");
        map.put("com.bigbasket.mobileapp","BigBasket");
        map.put("com.myntra.android","Myntra");
        map.put("com.meesho.supply","Meesho");
        map.put("com.netflix.mediaclient","Netflix");
        map.put("in.startv.hotstar","JioHotstar");
        map.put("com.amazon.avod.thirdpartyclient","Prime Video");
        map.put("com.storymatrix.drama","DramaBox");
        map.put("com.zyhwplatform.shortplay","FlickReels");
        map.put("in.mohalla.quicktv","QuickTV");
        map.put("com.vlv.aravali.reels","Kuku TV");
        map.put("com.changdu.mobovideo","MoboReels");
        map.put("com.dramawave.app","DramaWave");
        map.put("com.newleaf.app.android.victor","ReelShort");
        map.put("live.shorttv.apps","ShortMax");
        map.put("com.newreading.goodreels","GoodShort");
        map.put("com.radio.pocketfm","Pocket FM");
        map.put("com.vlv.aravali","Kuku FM");
        map.put("com.spotify.music","Spotify");
        map.put("com.sonyliv","SonyLIV");
        map.put("com.graymatrix.did","ZEE5");
        map.put("com.audible.application","Audible");
        map.put("com.google.android.apps.subscriptions.red","Google One");
        map.put("com.google.android.youtube","YouTube Premium");
        map.put("com.disney.disneyplus","Disney Plus");
        SOURCES = Collections.unmodifiableMap(map);
    }
    private static final Pattern BLOCK = Pattern.compile(
        "(?i)\\b(otp|pin|password|passcode|verification|code|failed|pending|declined|request|offer|reward|cashback|order|delivery|mandate)\\b|one[ -]?time");
    private static final Pattern MONEY = Pattern.compile("(?i)(₹|Rs\\.?|INR)\\s*[0-9]");
    private static final Pattern STATUS = Pattern.compile("(?i)\\b(sent|paid|received|credited|debited|spent|transferred)\\b");
    static final String AMAZON="in.amazon.mShop.android.shopping";
    static final Set<String> SHOPS=new HashSet<>(Arrays.asList("Amazon","Flipkart","Zepto","Blinkit","BigBasket","Instamart","Myntra","Meesho"));
    static final Set<String> PAYMENTS=new HashSet<>(Arrays.asList("BHIM","Google Pay","PhonePe","Paytm","Amazon Pay","Google Messages","Samsung Messages"));
    static final Pattern ORDER=Pattern.compile("(?i)\\b(order|refund|refunded|invoice|shipment|return)\\b");
    static final Pattern BILL=Pattern.compile("(?i)\\b(subscription|membership|renewal|renewed|renews|trial|autopay|billing|paid through|plan expired|payment failed|coins? purchased|tokens? purchased)\\b");
    static final Pattern SECRET=Pattern.compile("(?i)\\b(otp|pin|password|passcode|verification|code|request|offer|reward|cashback|promo|coupon|login|sign in)\\b|one[ -]?time");
    static Set<String> available(){
        Set<String> names=new LinkedHashSet<>(SOURCES.values());
        names.add("Amazon");
        names.add("Amazon Prime");
        return names;
    }
    static boolean allowed(String pkg, Set<String> enabled) {
        return (SOURCES.containsKey(pkg)&&enabled.contains(SOURCES.get(pkg)))||
            (AMAZON.equals(pkg)&&(enabled.contains("Amazon")||enabled.contains("Amazon Prime")));
    }
    static String source(String pkg,String text){
        if(!AMAZON.equals(pkg))return SOURCES.get(pkg);
        if(text.matches("(?is).*\\b(?:amazon )?prime(?: video)?\\b.*")&&BILL.matcher(text).find())return "Amazon Prime";
        if(ORDER.matcher(text).find())return "Amazon";
        return "Amazon Pay";
    }
    static boolean accepts(String pkg,String text) {
        if(!SOURCES.containsKey(pkg)||text.length()>1024||SECRET.matcher(text).find())return false;
        String name=source(pkg,text);
        if(SHOPS.contains(name))return ORDER.matcher(text).find()&&
            text.matches("(?is).*\\b(confirmed|placed|delivered|cancelled|canceled|refund|refunded|invoice|shipped|packed|returned|dispatched)\\b.*");
        if(name.equals("Google Play"))return BILL.matcher(text).find()||text.matches("(?is).*\\b(purchase|refund)\\b.*");
        if(!PAYMENTS.contains(name)){
            if(name.equals("YouTube Premium")&&!text.matches("(?is).*\\bpremium\\b.*"))return false;
            return BILL.matcher(text).find()&&text.matches("(?is).*\\b(renewed|renews|renewal|started|expires|expired|ends|ending|ending soon|cancelled|canceled|paused|charged|debited|paid|failed|purchased|activated|successful|due|retry|refunded|extended)\\b.*");
        }
        if(MONEY.matcher(text).find()&&text.matches("(?is).*\\b(autopay|mandate|subscription|pre-debit)\\b.*"))return true;
        return !BLOCK.matcher(text).find()&&MONEY.matcher(text).find()&&STATUS.matcher(text).find()
            &&(!"Amazon Pay".equals(name)||text.toUpperCase(Locale.ROOT).contains("UPI"));
    }
    static boolean active(long time, long now) {
        return time > now - TTL && time <= now + 60000;
    }
}
