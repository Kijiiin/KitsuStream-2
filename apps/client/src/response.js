export const NextResponse = {
  json(data,options={}) {
    return new Response(JSON.stringify(data),{...options,headers:{'Content-Type':'application/json',...options.headers}});
  }
};
