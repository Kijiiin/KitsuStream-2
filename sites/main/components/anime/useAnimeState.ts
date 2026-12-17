"use client";
import {useEffect,useState} from "react";
import {useUser} from "@/components/UserProvider";
import type {PlayerState, Position} from "@/lib/anime";

function empty(owner:string|null):PlayerState {
 return {owner,language:"ita",list:[],catalog:{},progress:{}};
}
export function useAnimeState(){
 const {user,ready}=useUser();
 const uid=user?.uid??null;
 const [snapshot,setSnapshot]=useState<PlayerState|null>(null);
 const [desktop,setDesktop]=useState(false);
 const storage="kitsu.anime.positions."+(uid||"guest");
 useEffect(()=>{
   if(!ready)return;
   const api=window.kitsuAnime;
   setDesktop(!!api);
   if(!api){
     const local=empty(uid);
     try{local.progress=JSON.parse(localStorage.getItem(storage)||"{}")}catch{}
     setSnapshot(local);return;
   }
   let alive=true, revision=0;
   const receive=(next:PlayerState)=>{
     if(!alive||next.owner!==uid)return;
     revision++;setSnapshot(next)
   };
   const off=api.onChange(receive);
   api.state().then(data=>{if(!revision)receive(data)}).catch(()=>{if(alive)setSnapshot(empty(uid))});
   return ()=>{alive=false;off()};
 },[uid,ready,storage]);
 const state=snapshot?.owner===uid?snapshot:null;
 function saveBrowser(key:string,entry:Position|null){
   const progress={...state?.progress};
   if(entry)progress[key]=entry;else delete progress[key];
   localStorage.setItem(storage,JSON.stringify(progress));
   setSnapshot({...empty(uid),...state,progress})
 }
 return {state,desktop,saveBrowser,setSnapshot}
}
