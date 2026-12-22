package com.budgettracker.app;
import java.io.*;
import java.security.*;
import java.nio.file.*;
public class TestAir {
    public static void main(String[] args) throws Exception {
        KeyStore keys=KeyStore.getInstance(new File(args[0]),System.getenv("PASS").toCharArray());
        PublicKey pub=keys.getCertificate(System.getenv("ALIAS")).getPublicKey();
        byte[] data=Files.readAllBytes(Path.of(args[1]));
        long now=System.currentTimeMillis();
        AirPackage pkg=AirPackage.verify(data,pub,now,true);
        if(!pkg.version.equals("1.15.0"))throw new AssertionError();
        String digest=java.util.HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(data));
        AirPackage.checkSelection(data,pkg.version,digest,pub,now);
        for(String[] selection:new String[][]{{"1.16.0",digest},{pkg.version,"0".repeat(64)}}){
            try { AirPackage.checkSelection(data,selection[0],selection[1],pub,now); throw new AssertionError(); }
            catch(IOException expected){}
        }
        for(int i=0;i<4;i++){
            byte[] changed=data.clone();
            if(i==0)changed[changed.length-10]^=1;
            if(i==1)changed[10]^=1;
            if(i==2)changed=new byte[0];
            try{
                AirPackage.verify(changed,pub,i==3?now+33L*86400000:now,true);
                throw new AssertionError("Rejected case "+i+" accepted");
            }catch(IOException|GeneralSecurityException expected){}
        }
        System.out.println("Valid signature, modified body, modified signature, truncation and expiry checks passed");
    }
}
