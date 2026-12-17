package app.kitsustream.mobile;

import android.media.MediaCodec;
import android.media.MediaExtractor;
import android.media.MediaFormat;
import android.media.MediaMuxer;
import java.io.File;
import java.io.IOException;
import java.nio.ByteBuffer;
import java.util.ArrayList;
import java.util.List;
import java.util.function.BooleanSupplier;

/** MP4 path for mobile devices without a supported FFmpeg ABI. No transcoding. */
final class CompatMuxer {
    private static final class Track {
        final MediaExtractor source;
        final int destination;
        Track(MediaExtractor source,int destination){this.source=source;this.destination=destination;}
    }
    static void merge(File output,File video,List<File> audio,List<String> languages,
                      BooleanSupplier cancelled) throws IOException {
        MediaMuxer mux=new MediaMuxer(output.getPath(),MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4);
        List<Track> tracks=new ArrayList<>();
        try{
            int bufferSize=add(tracks,mux,video,"video/",null);
            for(int i=0;i<audio.size();i++){
                bufferSize=Math.max(bufferSize,add(tracks,mux,audio.get(i),"audio/",languages.get(i)));
            }
            if(audio.isEmpty()||bufferSize>16*1024*1024)throw new IOException("Tracce non compatibili");
            ByteBuffer data=ByteBuffer.allocateDirect(Math.max(bufferSize,2*1024*1024));
            MediaCodec.BufferInfo info=new MediaCodec.BufferInfo();
            mux.start();
            while(true){
                if(cancelled.getAsBoolean())throw new IOException("Download interrotto");
                Track first=null;
                long pts=Long.MAX_VALUE;
                for(Track track:tracks){
                    long stamp=track.source.getSampleTime();
                    if(stamp>=0 && stamp<pts){first=track;pts=stamp;}
                }
                if(first==null)break;
                MediaExtractor in=first.source;
                int flags=in.getSampleFlags();
                if((flags&MediaExtractor.SAMPLE_FLAG_ENCRYPTED)!=0)throw new IOException("Contenuto protetto");
                data.clear();
                int size=in.readSampleData(data,0);
                if(size<0||size>data.capacity())throw new IOException("Campione non valido");
                info.set(0,size,pts,(flags&MediaExtractor.SAMPLE_FLAG_SYNC)!=0?MediaCodec.BUFFER_FLAG_KEY_FRAME:0);
                mux.writeSampleData(first.destination,data,info);
                in.advance();
            }
            mux.stop();
        }finally{
            for(Track track:tracks)track.source.release();
            mux.release();
        }
    }

    private static int add(List<Track> tracks,MediaMuxer mux,File file,String kind,String language)throws IOException{
        MediaExtractor input=new MediaExtractor();
        boolean added=false;
        try{
            input.setDataSource(file.getPath());
            for(int i=0;i<input.getTrackCount();i++){
                MediaFormat format=input.getTrackFormat(i);
                String mime=format.getString(MediaFormat.KEY_MIME);
                if(mime==null||!mime.startsWith(kind))continue;
                if(language!=null)format.setString(MediaFormat.KEY_LANGUAGE,language);
                input.selectTrack(i);
                if(input.getSampleTime()<0)throw new IOException("Traccia vuota");
                tracks.add(new Track(input,mux.addTrack(format)));
                added=true;
                return format.containsKey(MediaFormat.KEY_MAX_INPUT_SIZE)?format.getInteger(MediaFormat.KEY_MAX_INPUT_SIZE):0;
            }
            throw new IOException("Traccia mancante");
        }finally{if(!added)input.release();}
    }
}
