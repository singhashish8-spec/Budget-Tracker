package com.budgettracker.app;

import java.io.*;
import java.security.*;
import java.util.*;
import java.util.zip.*;
import java.nio.charset.StandardCharsets;

/** Wire format: signature length, signature, domain-bound header and ZIP. */
public final class AirPackage {
    public static final String DOMAIN="BudgetTracker/com.budgettracker.app/direct/11/bridge2/schema14/backup4/";
    static final int MAX=8*1024*1024;
    static final long FLOOR=1009000L; // embedded 1.9.0
    public final long sequence;
    public final String version;
    private final byte[] archive;

    private AirPackage(String version,long sequence,byte[] archive){
        this.version=version; this.sequence=sequence; this.archive=archive;
    }
    static String algorithm(Key key) throws GeneralSecurityException {
        if("RSA".equals(key.getAlgorithm())) return "SHA256withRSA";
        if("EC".equals(key.getAlgorithm())) return "SHA256withECDSA";
        throw new GeneralSecurityException("Unsupported signing key");
    }
    public static AirPackage verify(byte[] data,PublicKey key,long now,boolean installing) throws Exception {
        if(data.length>MAX) throw new IOException("Too large");
        DataInputStream input=new DataInputStream(new ByteArrayInputStream(data));
        int count=input.readUnsignedShort();
        if(count<48||count>1024||data.length<=count+2) throw new IOException("Invalid envelope");
        byte[] signature=new byte[count];
        input.readFully(signature);
        Signature verifier=Signature.getInstance(algorithm(key));
        verifier.initVerify(key);
        verifier.update(data,count+2,data.length-count-2);
        if(!verifier.verify(signature)) throw new SignatureException();
        int start=count+2,end=start;
        while(end<data.length && data[end]!=10 && end-start<180) end++;
        if(end>=data.length||data[end]!=10) throw new IOException("Bad header");
        String header=new String(data,start,end-start,StandardCharsets.US_ASCII);
        if(!header.startsWith(DOMAIN)) throw new IOException("Incompatible shell");
        String[] fields=header.substring(DOMAIN.length()).split("/",-1);
        if(fields.length!=2||!fields[0].matches("[1-9][0-9]{0,2}\\.(0|[1-9][0-9]{0,2})\\.(0|[1-9][0-9]{0,2})")) throw new IOException("Version");
        long number=0;
        for(String part:fields[0].split("\\.")) number=number*1000+Long.parseLong(part);
        long expires=Long.parseLong(fields[1]);
        if(number<=FLOOR || (installing && (expires<=now || expires-now>32L*86400000))) throw new IOException("Expired or outdated");
        return new AirPackage(fields[0],number,Arrays.copyOfRange(data,end+1,data.length));
    }
    static void checkSelection(byte[] bytes,String version,String sha256,PublicKey key,long now) throws Exception {
        StringBuilder hash=new StringBuilder();
        for(byte b:MessageDigest.getInstance("SHA-256").digest(bytes))
            hash.append(String.format(Locale.ROOT,"%02x",b & 255));
        if(!sha256.equals(hash.toString()) || !verify(bytes,key,now,true).version.equals(version))
            throw new IOException("Release changed");
    }
    public void extract(File root) throws IOException {
        if(!root.mkdir()) throw new IOException("Staging unavailable");
        Set<String> names=new HashSet<>();
        int total=0;
        try(ZipInputStream zip=new ZipInputStream(new ByteArrayInputStream(archive))){
            ZipEntry entry;
            byte[] buf=new byte[16384];
            while((entry=zip.getNextEntry())!=null){
                String name=entry.getName();
                if(!name.matches("index\\.html|favicon\\.svg|assets/[A-Za-z0-9_-][A-Za-z0-9._-]{0,150}\\.(js|css|wasm|svg|woff2|png|webp)") ||
                        !names.add(name)||names.size()>256) throw new IOException("Unexpected asset");
                File target=new File(root,name);
                if(!target.getCanonicalPath().startsWith(root.getCanonicalPath()+File.separator)) throw new IOException();
                if(!target.getParentFile().isDirectory()&&!target.getParentFile().mkdir()) throw new IOException();
                try(FileOutputStream out=new FileOutputStream(target)){
                    int n;
                    while((n=zip.read(buf))!=-1){
                        total+=n;
                        if(total>24*1024*1024) throw new IOException("Expanded limit");
                        out.write(buf,0,n);
                    }
                }
                if(target.length()==0) throw new IOException("Empty asset");
            }
        }
        if(!names.contains("index.html") || names.size()<2) throw new IOException("Missing assets");
    }
}
