export default function Image({priority,preload,unoptimized,fill,quality,placeholder,blurDataURL,loader,style,loading,sizes,...props}) {
  const layout=fill?{position:'absolute',inset:0,height:'100%',width:'100%'}:{};
  return <img {...props} decoding="async" loading={priority||preload?'eager':loading||'lazy'}
    style={{color:'transparent',...layout,...style}} data-nimg={fill?'fill':'1'} />;
}
