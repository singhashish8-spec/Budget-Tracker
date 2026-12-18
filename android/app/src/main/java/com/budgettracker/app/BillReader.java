package com.budgettracker.app;

import android.app.Activity;
import android.content.Intent;
import android.graphics.*;
import android.graphics.pdf.PdfRenderer;
import android.os.ParcelFileDescriptor;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.*;
import com.getcapacitor.annotation.*;
import com.google.android.gms.tasks.Tasks;
import com.google.mlkit.vision.common.InputImage;
import com.google.mlkit.vision.text.*;
import com.google.mlkit.vision.text.latin.TextRecognizerOptions;
import java.io.*;
import java.util.concurrent.*;

@CapacitorPlugin(name="BillReader")
public class BillReader extends Plugin {
    private static final ExecutorService IO=Executors.newSingleThreadExecutor();

    @PluginMethod public void pick(PluginCall call) {
        Intent i=new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
            .setType("*/*").putExtra(Intent.EXTRA_MIME_TYPES,new String[]{"image/*","application/pdf","text/plain"});
        startActivityForResult(call,i,"read");
    }
    private String scan(TextRecognizer reader, Bitmap image) throws Exception {
        try {
            return Tasks.await(reader.process(InputImage.fromBitmap(image,0)),40,TimeUnit.SECONDS).getText();
        } finally { image.recycle(); }
    }
    @ActivityCallback private void read(PluginCall call, ActivityResult result) {
        if(call==null)return;
        if(result.getResultCode()!=Activity.RESULT_OK||result.getData()==null){call.resolve(new JSObject());return;}
        android.net.Uri uri=result.getData().getData();
        if(uri==null||!"content".equals(uri.getScheme())){call.reject("Choose a document");return;}
        IO.execute(()->{
            try {
                android.content.ContentResolver resolver=getContext().getContentResolver();
                String mime=resolver.getType(uri);
                StringBuilder out=new StringBuilder();
                try(ParcelFileDescriptor fd=resolver.openFileDescriptor(uri,"r");
                    TextRecognizer reader=TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS)){
                    if(fd==null||fd.getStatSize()>16000000)throw new IOException();
                    if("application/pdf".equals(mime)){
                        try(PdfRenderer pdf=new PdfRenderer(fd)){
                            if(pdf.getPageCount()>8)throw new IOException();
                            for(int j=0;j<pdf.getPageCount();j++){
                                try(PdfRenderer.Page page=pdf.openPage(j)){
                                    float scale=2000f/Math.max(page.getWidth(),page.getHeight());
                                    Bitmap bmp=Bitmap.createBitmap(Math.round(page.getWidth()*scale),Math.round(page.getHeight()*scale),Bitmap.Config.ARGB_8888);
                                    bmp.eraseColor(Color.WHITE);
                                    page.render(bmp,null,null,PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY);
                                    out.append(scan(reader,bmp)).append('\n');
                                }
                            }
                        }
                    }else if("text/plain".equals(mime)){
                        try(Reader in=new InputStreamReader(new FileInputStream(fd.getFileDescriptor()),"UTF-8")){
                            char[] buf=new char[4096]; int n;
                            while((n=in.read(buf))!=-1){out.append(buf,0,n);if(out.length()>80000)throw new IOException();}
                        }
                    }else if(mime!=null&&mime.startsWith("image/")){
                        BitmapFactory.Options o=new BitmapFactory.Options();
                        o.inSampleSize=1; o.inJustDecodeBounds=true;
                        BitmapFactory.decodeFileDescriptor(fd.getFileDescriptor(),null,o);
                        if(o.outWidth<1||o.outHeight<1)throw new IOException();
                        while(Math.max(o.outWidth,o.outHeight)/o.inSampleSize>2400)o.inSampleSize*=2;
                        o.inJustDecodeBounds=false;
                        out.append(scan(reader,BitmapFactory.decodeFileDescriptor(fd.getFileDescriptor(),null,o)));
                    }else throw new IOException();
                }
                if(out.length()>80000||out.length()==0)throw new IOException();
                JSObject value=new JSObject();value.put("text",out.toString());call.resolve(value);
            }catch(Exception ex){call.reject("Choose a clear image, plain text or unlocked PDF up to 8 pages and 16 MB.");}
        });
    }
}
