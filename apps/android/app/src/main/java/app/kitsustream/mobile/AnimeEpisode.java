package app.kitsustream.mobile;

import org.json.JSONArray;
import org.json.JSONObject;
import org.json.JSONException;
import java.util.Objects;

/** An episode is data, never a URL supplied by the catalog or by an embedded video. */
final class AnimeEpisode {
    final JSONObject data;
    final String owner;
    final int index;
    private final JSONArray variants;

    AnimeEpisode(JSONObject json,String user) throws JSONException {
        data=json;
        owner=json.isNull("owner")?null:json.getString("owner");
        variants=json.getJSONArray("variants");
        if(!Objects.equals(owner,user)||json.getInt("animeId")<=0||!json.getString("slug").matches("[a-zA-Z0-9-]{1,400}")||
                !Double.isFinite(json.getDouble("n"))||json.getDouble("n")<0||variants.length()>12||
                json.getString("title").length()>500)throw new IllegalArgumentException();
        int at=-1;
        for(int i=0;i<variants.length();i++){
            JSONObject v=variants.getJSONObject(i);
            String language=v.getString("language");
            if(v.getLong("id")<=0||!language.matches("ita|jpn|chn|kor|eng"))throw new IllegalArgumentException();
            if(lang().equals(language))at=i;
        }
        if(at<0)throw new IllegalArgumentException();
        index=at;
    }
    boolean series(){return data.optBoolean("series");}
    String lang(){return data.optString("lang");}
    boolean precedes(AnimeEpisode other){
        return series()&&other.series()&&data.optInt("animeId")==other.data.optInt("animeId")&&
                data.optDouble("n")<other.data.optDouble("n")&&Objects.equals(owner,other.owner)&&lang().equals(other.lang());
    }
    String url(){
        return "https://animeunity.cv/anime/"+data.optInt("animeId")+"-"+data.optString("slug")+"/"+variants.optJSONObject(index).optLong("id");
    }
    AnimeEpisode variant(int i) throws JSONException {
        return new AnimeEpisode(new JSONObject(data.toString()).put("lang",variants.getJSONObject(i).getString("language")),owner);
    }
    String[] labels(){
        String[] result=new String[variants.length()];
        for(int i=0;i<result.length;i++)result[i]=switch(variants.optJSONObject(i).optString("language")){
            case "ita" -> "Italiano";
            case "jpn" -> "Giapponese · Sub ITA";
            case "chn" -> "Cinese · Sub ITA";
            case "kor" -> "Coreano · Sub ITA";
            default -> "Inglese · Sub ITA";
        };
        return result;
    }
}
