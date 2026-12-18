package com.budgettracker.app;

import android.graphics.*;
import com.google.mlkit.vision.text.*;
import com.google.mlkit.vision.text.latin.TextRecognizerOptions;
import org.junit.Test;
import static org.junit.Assert.*;

public class ReceiptTest {
    @Test public void offlineInvoice() throws Exception {
        Bitmap bmp=Bitmap.createBitmap(1000,600,Bitmap.Config.ARGB_8888);
        Canvas canvas=new Canvas(bmp);
        canvas.drawColor(Color.WHITE);
        Paint paint=new Paint(Paint.ANTI_ALIAS_FLAG);
        paint.setColor(Color.BLACK);
        paint.setTextSize(64);
        canvas.drawText("Zepto Order ZX1234",70,120,paint);
        canvas.drawText("Milk INR 125",70,260,paint);
        canvas.drawText("Grand Total INR 125",70,420,paint);
        try(TextRecognizer reader=TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS)){
            java.lang.reflect.Method scan=BillReader.class.getDeclaredMethod("scan",TextRecognizer.class,Bitmap.class);
            scan.setAccessible(true);
            String result=(String)scan.invoke(new BillReader(),reader,bmp);
            assertTrue(result.contains("125"));
            assertTrue(result.toLowerCase(java.util.Locale.ROOT).contains("milk"));
        }
    }
}
