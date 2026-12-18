package com.budgettracker.app;

import java.io.*;
import java.security.*;
import java.nio.file.*;
import java.util.zip.*;
import java.nio.charset.StandardCharsets;

public final class SignAir {
    public static void main(String[] args) throws Exception {
        KeyStore keys=KeyStore.getInstance(new File(args[0]),System.getenv("PASS").toCharArray());
        String alias=System.getenv("ALIAS");
        PrivateKey key=(PrivateKey)keys.getKey(alias,System.getenv("KEY_PASS").toCharArray());
        Path root=Paths.get(args[1]);
        long now=System.currentTimeMillis();
        ByteArrayOutputStream body=new ByteArrayOutputStream();
        body.write((AirPackage.DOMAIN+args[2]+"/"+(now+30L*86400000)+"\n").getBytes(StandardCharsets.US_ASCII));
        try(ZipOutputStream zip=new ZipOutputStream(body);var paths=Files.walk(root)){
            for(Path path:paths.filter(Files::isRegularFile).sorted().toList()){
                zip.putNextEntry(new ZipEntry(root.relativize(path).toString().replace(File.separatorChar,'/')));
                Files.copy(path,zip);
                zip.closeEntry();
            }
        }
        Signature signer=Signature.getInstance(AirPackage.algorithm(key));
        signer.initSign(key);
        signer.update(body.toByteArray());
        byte[] signed=signer.sign();
        ByteArrayOutputStream result=new ByteArrayOutputStream();
        DataOutputStream out=new DataOutputStream(result);
        out.writeShort(signed.length);
        out.write(signed);
        body.writeTo(out);
        AirPackage pkg=AirPackage.verify(result.toByteArray(),keys.getCertificate(alias).getPublicKey(),now,true);
        pkg.extract(Files.createTempDirectory("bt-air").resolve("web").toFile());
        Files.write(Paths.get(args[3]),result.toByteArray());
    }
}
