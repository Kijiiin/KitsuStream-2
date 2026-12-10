(() => {
  if (window !== window.top || typeof KitsuAndroid === "undefined") return;
  const pending = new Map();
  const subscribers = { progress: new Set(), finish: new Set() };
  let sequence = 0;
  const send = (method, args) => new Promise((resolve, reject) => {
    const id = ++sequence;
    const timeout = setTimeout(() => {
      pending.delete(id);
      reject(new Error("L’app non ha risposto."));
    }, method === "download" ? 600000 : 10000);
    pending.set(id, { resolve, reject, timeout });
    KitsuAndroid.postMessage(JSON.stringify({ id, method, args }));
  });

  KitsuAndroid.onmessage = ({ data }) => {
    const message = JSON.parse(data);
    if (message.event) {
      for (const listener of subscribers[message.event] ?? []) listener(message.value);
      return;
    }
    const request = pending.get(message.id);
    if (!request) return;
    clearTimeout(request.timeout);
    pending.delete(message.id);
    if (message.error) request.reject(new Error(message.error));
    else request.resolve(message.value);
  };

  function subscribe(key, listener) {
    subscribers[key].add(listener);
    return () => subscribers[key].delete(listener);
  }

  window.kitsuDownload = (request) => send("download", [request]);
  window.kitsuPlayback = {
    open: (request) => send("open", [request]),
    read: (owner) => send("read", [owner]),
    acknowledge: (owner, key, revision) => send("ack", [owner, key, revision]),
    onChange: (listener) => subscribe("progress", listener),
    setFinishOwner: (owner) => send("finishOwner", [owner]),
    onFinishRequest: (listener) => subscribe("finish", listener),
    replyToFinish: (id, result) => send("finishResult", [id, result]),
  };
})();
