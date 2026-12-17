package app.kitsustream.mobile;

import java.util.ArrayList;
import java.util.List;
import java.util.function.LongFunction;
import java.util.function.Predicate;
import java.util.function.ToLongFunction;

final class DownloadSpace {
    private DownloadSpace(){}
    static <T> String describe(List<T> files,ToLongFunction<T> size,LongFunction<String> format){
        long total=0;boolean unknown=false;
        for(T file:files){
            long bytes=size.applyAsLong(file);
            if(bytes<0)unknown=true;else total+=bytes;
        }
        if(unknown && total==0)return "Dimensione sconosciuta";
        return (unknown?"Almeno ":"")+format.apply(total);
    }
    static <T> List<T> removeConfirmed(List<T> files,Predicate<T> remove){
        List<T> removed=new ArrayList<>();
        for(T file:files){
            if(Thread.currentThread().isInterrupted())break;
            if(remove.test(file))removed.add(file);
        }
        return removed;
    }
}
