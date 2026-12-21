"use strict";
const $ = (id) => document.getElementById(id),
  el = (tag, parent, txt = "") => {
    const n = document.createElement(tag);
    n.textContent = txt;
    parent.append(n);
    return n;
  };
const paint = (n, i, s = "") => {
  n.innerHTML = icons[i];
  if (s) n.append(document.createTextNode(s));
};
function btn(parent, i, action, label = "") {
  let b = el("button", parent);
  paint(b, i, label);
  b.onclick = action;
  return b;
}
let lang = localStorage.getItem("language"),
  w,
  mode,
  stream,
  peer,
  hostLink,
  session = 0,
  front = true,
  started,
  rec,
  timeout,
  meter,
  ac,
  tick,
  urls = [],
  lock,
  camVersion = 0;
let calls = new Map(),
  links = new Map(),
  people = new Map(),
  pending = new Map(),
  mine,
  roomCode;
const t = (hi, en) => (lang === "hi" ? hi : en),
  fmt = (ms) => new Date(ms).toISOString().slice(ms >= 3600000 ? 11 : 14, 19);
function msg(s) {
  $("toast").textContent = s;
  $("toast").hidden = false;
  clearTimeout(timeout);
  timeout = setTimeout(() => ($("toast").hidden = true), 4500);
}
function screen(id) {
  document.querySelectorAll("section").forEach((n) => (n.hidden = n.id !== id));
  $("lang").hidden = !["home", "languages"].includes(id);
  window.scrollTo(0, 0);
}
document.querySelectorAll("[data-icon]").forEach((b) => {
  paint(b, b.dataset.icon);
  b.ariaLabel = b.dataset.icon;
});
for (const wave of document.querySelectorAll(".wave"))
  for (let i = 0; i < 64; i++) {
    let b = el("b", wave);
    b.style.height =
      6 +
      Math.pow(Math.sin(i * 0.16), 2) * Math.abs(Math.cos(i * 0.77)) * 76 +
      "%";
    if (i >= 29 && i < 34) b.style.background = "#ff744f";
  }
for (let [key, a] of Object.entries(locales)) {
  const b = el("button", $("choices"), a.split("|")[0]);
  b.lang = key;
  b.onclick = () => {
    localStorage.setItem("language", (lang = key));
    home();
  };
}
$("lang").onclick = () => screen("languages");
$("info").onclick = () => $("about").showModal();
function home() {
  if (!locales[lang]) return screen("languages");
  w = locales[lang].split("|");
  document.documentElement.lang = lang;
  document.documentElement.dir = ["ur", "sd", "ks"].includes(lang)
    ? "rtl"
    : "ltr";
  $("title").textContent = w[1];
  paint($("start"), "video", w[2]);
  $("joinTitle").textContent = w[3];
  paint($("solo"), "mic", w[4]);
  $("listTitle").textContent = w[5];
  $("nickname").placeholder = w[6];
  $("notesLabel").textContent = w[10];
  $("consent").textContent = w[7];
  $("join").ariaLabel = w[3];
  screen("home");
  files();
}
$("start").onclick = () => setup("host");
$("solo").onclick = () => setup("solo");
$("joinForm").onsubmit = (e) => {
  e.preventDefault();
  roomCode = $("code").value.toUpperCase().replace(/[\s-]/g, "");
  if (!/^[A-Z2-9]{12}$/.test(roomCode))
    return msg(t("12 अक्षर वाला कोड डालें", "Enter a 12-character code"));
  setup("guest");
};
let logo=null, logoBusy=false, bell=null;
function displayLogo(){
  $("brandChoose").textContent=logo?t("लोगो बदलें","Change logo"):t("＋ ब्रांड लोगो अपलोड करें","＋ Upload brand logo");
  $("removeLogo").textContent=t("हटाएँ","Remove");
  $("removeLogo").hidden=!logo;
  $("brandHint").textContent="PNG · JPG · WebP · 5 MB — "+t("इस डिवाइस की संयुक्त या सोलो रिकॉर्डिंग पर।","On this device’s full-call or solo recording.");
  for(const id of ["previewLogo","roomLogo"]){
    $(id).hidden=!logo;
    if(logo)$(id).src=logo.toDataURL();else $(id).removeAttribute("src");
  }
}
$("removeLogo").onclick=()=>{logo=null;displayLogo()};
$("logoFile").onchange=async e=>{
  let file=e.target.files[0];e.target.value="";
  if(!file||logoBusy)return;
  logoBusy=true;
  const url=URL.createObjectURL(file);
  try{
    if(!["image/png","image/jpeg","image/webp"].includes(file.type)||file.size>5242880)throw Error();
    const img=new Image();img.src=url;await img.decode();
    const k=Math.min(1,480/img.naturalWidth,180/img.naturalHeight);
    const c=document.createElement("canvas");
    c.width=Math.max(1,Math.round(img.naturalWidth*k));c.height=Math.max(1,Math.round(img.naturalHeight*k));
    c.getContext("2d").drawImage(img,0,0,c.width,c.height);
    logo=c;displayLogo();
  }catch{msg(t("मान्य PNG, JPG या WebP चुनें (5 MB तक)","Choose PNG, JPG or WebP up to 5 MB"))}
  finally{URL.revokeObjectURL(url);logoBusy=false}
};
function armBell(){
  try{
    bell=new AudioContext();
    bell.resume().catch(()=>{});
    const silent=bell.createBufferSource();
    silent.buffer=bell.createBuffer(1,1,bell.sampleRate);
    silent.connect(bell.destination);silent.start();
  }catch{}
}
async function guestBell(){
  const ctx=bell;
  if(!ctx)return;
  try{
    if(ctx.state==="suspended")await ctx.resume();
    if(ctx!==bell)return;
    for(const [offset,hz] of [[0,659],[.19,880]]){
      const at=ctx.currentTime+offset,osc=ctx.createOscillator(),gain=ctx.createGain();
      osc.frequency.value=hz;
      gain.gain.setValueAtTime(.0001,at);
      gain.gain.exponentialRampToValueAtTime(.16,at+.018);
      gain.gain.exponentialRampToValueAtTime(.0001,at+.39);
      osc.connect(gain).connect(ctx.destination);osc.start(at);osc.stop(at+.4);
    }
  }catch{}
}
function updateOverlay(){
  $("roomLogo").hidden=!logo||$("source").selectedIndex!==1;
}
$("source").onchange=updateOverlay;

function setup(kind) {
  displayLogo();
  mode = kind;
  screen("setup");
  $("agree").checked = false;
  $("agree").parentElement.hidden = kind === "solo";
  $("pre").textContent = w[{ host: 2, guest: 3, solo: 4 }[kind]];
  paint(
    $("go"),
    "arrow-right",
    kind === "guest" ? w[3] : kind === "host" ? w[2] : w[8],
  );
  $("privacy").textContent =
    (kind === "solo"
      ? ""
      : t(
          "सभी पूरी कॉल भी रिकॉर्ड कर सकते हैं। PeerJS और Google STUN से कनेक्शन बनता है। दूसरे पक्ष को आपका IP दिख सकता है। ",
          "Everyone can record the full call. PeerJS and Google STUN assist setup. Peers may see your IP. ",
        )) +
    t(
      "रिकॉर्डिंग इसी डिवाइस पर रहेगी। स्क्रीन खुली रखें।",
      "Recordings stay on this device. Keep this screen open.",
    );
  camera();
}
function release() {
  clearInterval(meter);
  ac?.close().catch(() => {});
  ac = null;
  stream?.getTracks().forEach((tr) => tr.stop());
  stream = null;
  $("preview").srcObject = null;
}
async function camera() {
  const version = ++camVersion;
  release();
  $("go").disabled = true;
  $("res").textContent = "…";
  let h = +$("quality").value;
  $("flip").disabled = !h;
  try {
    let s = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
      video: h
        ? {
            height: { ideal: h },
            width: { ideal: Math.round((h * 16) / 9) },
            frameRate: { ideal: 30 },
            facingMode: { ideal: front ? "user" : "environment" },
          }
        : false,
    });
    if (version !== camVersion) {
      s.getTracks().forEach((tr) => tr.stop());
      return;
    }
    stream = s;
    $("preview").srcObject = s;
    const v = s.getVideoTracks()[0]?.getSettings();
    $("res").textContent = v ? v.width + " × " + v.height : "Audio";
    $("go").disabled = false;
    try {
      ac = new AudioContext();
      let a = ac.createAnalyser();
      ac.createMediaStreamSource(s).connect(a);
      let values = new Uint8Array(a.fftSize);
      meter = setInterval(() => {
        a.getByteTimeDomainData(values);
        $("level").value =
          Math.max(...values.map((x) => Math.abs(x - 128))) / 85;
      }, 100);
    } catch {}
  } catch (e) {
    $("res").textContent =
      t("कैमरा और माइक की अनुमति जाँचें", "Check camera and microphone access") +
      " · " +
      e.name;
  }
}
$("back").onclick = () => {
  camVersion++;
  release();
  home();
};
$("quality").onchange = camera;
$("flip").onclick = () => {
  front = !front;
  camera();
};
const randomID = () =>
  Array.from(
    crypto.getRandomValues(new Uint8Array(12)),
    (n) => "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"[n % 32],
  ).join("");
function status(s) {
  $("status").textContent = s;
}
function tile(id, name, s) {
  let f = $(id);
  if (!f) {
    f = el("div", $("tiles"));
    f.className = "frame";
    f.id = id;
    let v = el("video", f);
    v.autoplay = true;
    v.playsInline = true;
    v.muted = id === mine.id;
    el("span", f, name);
  }
  if (s) {
    let v = f.firstChild;
    if (v.srcObject === s) return;
    v.srcObject = s;
    v.play().catch(() => {
      f.onclick = () => v.play();
      msg(t("वीडियो पर टैप करें", "Tap video to play"));
    });
  }
}
function showRec(id, active) {
  let tile = $(id);
  if (tile)
    tile.lastChild.textContent =
      (active ? "🔴 " : "") +
      (id === mine.id ? mine.name : people.get(id)?.name || "");
}
const valid = (id) => /^ss-[A-Z2-9]{12}$/.test(id);
function media(c) {
  const id = c.peer;
  if (!people.has(id) || calls.has(id)) {
    c.close();
    return;
  }
  calls.set(id, c);
  c.on("stream", (s) => {
    const sender = c.peerConnection
      ?.getSenders()
      .find((x) => x.track?.kind === "video");
    if (sender) {
      const params = sender.getParameters();
      if (params.encodings?.length) {
        params.encodings[0].maxBitrate = 950000;
        sender.setParameters(params).catch(() => {});
      }
    }
    if (calls.get(id) !== c) return;
    tile(id, people.get(id).name, s);
    showRec(id, people.get(id).rec);
    status(t("कनेक्टेड", "Connected"));
  });
  c.on("error", () => status(t("नेटवर्क जाँचें", "Check connection")));
  c.on("close", () => {
    if (calls.get(id) === c) {
      calls.delete(id);
      $(id)?.remove();
      status(t("कनेक्शन टूटा। फिर जुड़ें।", "Connection lost. Rejoin."));
    }
  });
}
function removePerson(id) {
  people.delete(id);
  calls.get(id)?.close();
  calls.delete(id);
  $(id)?.remove();
}
function broadcast() {
  for (let d of links.values())
    if (d.open) d.send({ roster: [mine, ...people.values()] });
}
function incoming(d) {
  if (
    mode !== "host" ||
    !valid(d.peer) ||
    pending.size >= 8 ||
    links.has(d.peer) ||
    pending.has(d.peer)
  )
    return d.close();
  const id = d.peer,
    name = String(d.metadata?.name || "Guest").slice(0, 32);
  let row = el("div", $("waiting"), name);
  row.className = "line";
  pending.set(id, d);
  guestBell();
  const clear = () => {
    row.remove();
    pending.delete(id);
  };
  let timer = setTimeout(() => {
    clear();
    d.close();
  }, 60000);
  const admit = btn(row, "check", () => {
    if (!d.open || links.size >= 3)
      return msg(t("रूम भरा है या मेहमान ऑफलाइन है", "Room full or guest offline"));
    clearTimeout(timer);
    clear();
    links.set(id, d);
    people.set(id, { id, name, rec: false });
    broadcast();
  });
  admit.disabled = !d.open;
  d.on("open", () => (admit.disabled = false));
  btn(row, "x", () => {
    clearTimeout(timer);
    clear();
    d.close();
  });
  d.on("data", (x) => {
    if (links.get(id) === d && typeof x?.rec === "boolean") {
      people.get(id).rec = x.rec;
      showRec(id, x.rec);
      broadcast();
    }
  });
  d.on("close", () => {
    clearTimeout(timer);
    if (pending.get(id) === d) clear();
    if (links.get(id) === d) {
      links.delete(id);
      removePerson(id);
      broadcast();
    }
  });
}
function roster(x) {
  if (!Array.isArray(x?.roster) || x.roster.length > 4) return;
  let before = true,
    ids = new Set(x.roster.map((p) => p.id));
  for (let id of people.keys()) if (!ids.has(id)) removePerson(id);
  for (let p of x.roster) {
    if (!valid(p.id)) continue;
    if (p.id === mine.id) {
      before = false;
      continue;
    }
    people.set(p.id, p);
    if (before && !calls.has(p.id)) {
      let c = peer.call(p.id, stream);
      if (c) media(c);
    }
    showRec(p.id, p.rec);
  }
}
function network() {
  const gen = session;
  let p = (peer = new Peer(mine.id, {
    config: { iceServers: [{ urls: "stun:stun.l.google.com:19302" }] },
    ...window.LOCAL_TEST,
  }));
  status(t("जुड़ रहे हैं…", "Connecting…"));
  p.on("error", (e) => {
    if (gen === session)
      status(t("कोड या नेटवर्क जाँचें", "Check code or network") + " · " + e.type);
  });
  p.on("disconnected", () => {
    if (gen === session) status(t("सिग्नल सेवा से संपर्क टूटा", "Signaling offline"));
  });
  p.on("connection", (d) => {
    if (gen === session) incoming(d);
  });
  p.on("call", (c) => {
    setTimeout(() => {
      if (gen !== session || !people.has(c.peer) || calls.has(c.peer))
        return c.close();
      media(c);
      c.answer(stream);
    }, 350);
  });
  p.on("open", () => {
    if (gen !== session) return;
    if (mode === "host") {
      $("invite").disabled = false;
      status(
        t(
          "कोड कॉपी करके मेहमान को भेजें। जुड़ने के लिए ✓ दबाएँ।",
          "Copy the code and send it. Tap ✓ to admit guests.",
        ),
      );
      return;
    }
    const d = (hostLink = p.connect("ss-" + roomCode, {
      metadata: { name: mine.name },
      reliable: true,
    }));
    d.on("open", () => {
      if (gen === session)
        status(t("होस्ट की अनुमति का इंतज़ार है…", "Waiting for host…"));
    });
    d.on("data", (x) => {
      if (gen === session) roster(x);
    });
    d.on("close", () => {
      if (gen === session) {
        for (let id of [...people.keys()]) removePerson(id);
        status(t("रूम बंद या प्रवेश अस्वीकृत", "Room closed or request declined"));
        if (rec) stopRec();
      }
    });
    setTimeout(() => {
      if (gen === session && !d.open && !people.size)
        status(
          t(
            "कनेक्शन नहीं बना। कोड जाँचें या नेटवर्क बदलें।",
            "Unable to connect. Check code or switch networks.",
          ),
        );
    }, 18000);
  });
}
$("go").onclick = () => {
  if(logoBusy)return msg(t("लोगो लोड हो रहा है","Loading logo"));
  const name = $("nickname").value.trim();
  if (!name) return msg(w[6]);
  if (mode !== "solo" && !$("agree").checked) return msg(w[7]);
  clearInterval(meter);
  ac?.close().catch(() => {});
  ac = null;
  $("preview").srcObject = null;
  session++;
  screen("room");
  if(mode==="host")armBell();
  $("tiles").replaceChildren();
  $("waiting").replaceChildren();
  if (mode === "host") roomCode = randomID();
  mine = {
    id: "ss-" + (mode === "host" ? roomCode : randomID()),
    name,
    rec: false,
  };
  tile(mine.id, name, stream);
  $("invite").hidden = mode === "solo";
  $("invite").disabled = mode === "host";
  if (mode !== "solo")
    paint($("invite"), "copy", roomCode.match(/..../g).join("-"));
  $("cam").hidden = !stream.getVideoTracks().length;
  for (let i of ["mic", "cam"]) $(i).classList.remove("on");
  $("clock").textContent = "00:00";
  $("notes").value = "";
  $("mark").disabled = true;
  paint($("record"), "circle", w[8]);
  $("record").classList.remove("on");
  $("source").hidden = mode === "solo";
  const mixedDefault=mode!=="solo"||!!(logo&&stream.getVideoTracks().length);
  $("source").selectedIndex = mixedDefault?1:0;
  updateOverlay();
  $("source").options[0].textContent = t(
    "सिर्फ मेरा कैमरा / माइक",
    "My camera / mic only",
  );
  $("source").options[1].textContent = t("पूरी कॉल · साथ-साथ · 720p", "Full call · Side by side · 720p");
  $("source").options[1].disabled = !HTMLCanvasElement.prototype.captureStream;
  if(mixedDefault&&!HTMLCanvasElement.prototype.captureStream)$("source").hidden=false;
  status(t("केवल आपकी अपनी रिकॉर्डिंग", "Your track only"));
  if (mode !== "solo") network();
  else startRec();
  const gen = session;
  navigator.wakeLock
    ?.request("screen")
    .then((x) => {
      if (gen === session) lock = x;
      else x.release();
    })
    .catch(() => {});
};
$("invite").onclick = async () => {
  try {
    if (window.Native) Native.copy(roomCode);
    else await navigator.clipboard.writeText(roomCode);
    msg(t("कोड कॉपी हुआ", "Code copied"));
  } catch {
    prompt("Code", roomCode);
  }
};
for (const key of ["mic", "cam"])
  $(key).onclick = () => {
    let tr =
      key === "mic" ? stream.getAudioTracks()[0] : stream.getVideoTracks()[0];
    tr.enabled = !tr.enabled;
    $(key).classList.toggle("on", !tr.enabled);
  };
$("mark").onclick = () => {
  $("notes").value += "\n[" + $("clock").textContent + "] ";
  $("notes").parentElement.open = true;
  $("notes").focus();
};
const db = new Promise((ok, no) => {
  let r = indexedDB.open("samvaad", 1);
  r.onupgradeneeded = () => {
    for (let n of ["clips", "parts"]) r.result.createObjectStore(n);
  };
  r.onsuccess = () => ok(r.result);
  r.onerror = () => no(r.error);
});
async function work(name, fn) {
  const d = await db;
  return new Promise((yes, no) => {
    let tx = d.transaction(name, "readwrite"),
      r = fn(tx.objectStore(name));
    tx.oncomplete = () => yes(r?.result);
    tx.onabort = () => no(tx.error);
  });
}
const put = (clip) => work("clips", (s) => s.put(clip, clip.id)),
  range = (id) => IDBKeyRange.bound([id, 0], [id, Number.MAX_SAFE_INTEGER]);
const fault = () =>
  msg(
    t(
      "स्टोरेज या रिकॉर्डिंग में समस्या। खाली जगह जाँचें।",
      "Storage or recorder error. Check free space.",
    ),
  );
function signal(on) {
  $("source").disabled = on;
  mine.rec = on;
  showRec(mine.id, on);
  if (mode === "host") broadcast();
  if (hostLink?.open) hostLink.send({ rec: on });
  $("record").classList.toggle("on", on);
  paint($("record"), on ? "square" : "circle", on ? w[9] : w[8]);
  $("mark").disabled = !on;
}
// The recorder uses a stable destination even when guests join or leave.
function composite() {
  const canvas = document.createElement("canvas");
  canvas.width = 1280;
  canvas.height = 720;
  const ctx = canvas.getContext("2d"),
    audio = new AudioContext(),
    bus = audio.createMediaStreamDestination();
  const inputs = new Map();
  const brand=logo;
  function draw() {
    const hostId=mode==="guest"?hostLink?.peer:mine.id;
    const tiles = [...$("tiles").children].sort((a,b)=>Number(b.id===hostId)-Number(a.id===hostId)),
      cols = tiles.length === 1 ? 1 : 2,
      rows = tiles.length > 2 ? 2 : 1;
    const width = 1280 / cols,
      height = 720 / rows;
    ctx.fillStyle = "#0b2828";
    ctx.fillRect(0, 0, 1280, 720);
    for (const [s, node] of inputs)
      if (!tiles.some((f) => f.firstChild.srcObject === s)) {
        node.disconnect();
        inputs.delete(s);
      }
    tiles.forEach((f, i) => {
      const v = f.firstChild,
        s = v.srcObject,
        x = (i % cols) * width,
        y = Math.floor(i / cols) * height;
      if (s?.getAudioTracks().length && !inputs.has(s)) {
        let node = audio.createMediaStreamSource(s);
        node.connect(bus);
        inputs.set(s, node);
      }
      if (v.readyState >= 2 && v.videoWidth) {
        let k = Math.min(width / v.videoWidth, height / v.videoHeight),
          w = v.videoWidth * k,
          h = v.videoHeight * k;
        ctx.drawImage(v, x + (width - w) / 2, y + (height - h) / 2, w, h);
      }
      const name = (f.id === mine.id ? mine : people.get(f.id))?.name || "";
      ctx.font = "bold 22px sans-serif";
      ctx.fillStyle = "#102b2bd9";
      ctx.fillRect(
        x + 12,
        y + height - 54,
        Math.min(width - 24, ctx.measureText(name).width + 34),
        42,
      );
      ctx.fillStyle = "white";
      ctx.fillText(name, x + 28, y + height - 26, width - 56);
    });
    if(brand){
      const k=Math.min(208/brand.width,76/brand.height);
      ctx.save();ctx.shadowColor="#0006";ctx.shadowBlur=5;
      ctx.drawImage(brand,1280-22-brand.width*k,20,brand.width*k,brand.height*k);
      ctx.restore();
    }
  }
  const mixed = canvas.captureStream(24);
  mixed.addTrack(bus.stream.getAudioTracks()[0]);
  audio.resume();
  draw();
  const timer = setInterval(draw, 1000 / 24);
  return {
    stream: mixed,
    close() {
      clearInterval(timer);
      audio.close();
      mixed.getTracks().forEach((tr) => tr.stop());
    },
  };
}
async function startRec() {
  let mix;
  if (rec) return;
  if($("source").selectedIndex===1){
    if(!HTMLCanvasElement.prototype.captureStream)return msg(t("इस डिवाइस में संयुक्त रिकॉर्डिंग उपलब्ध नहीं है। दूसरा ब्राउज़र आज़माएँ।","Full recording unavailable. Try another browser."));
    const others=[...document.querySelectorAll("#tiles video")].filter(v=>v.srcObject!==stream);
    if(mode!=="solo"&&!others.some(v=>v.srcObject?.getVideoTracks().length?v.readyState>=2&&v.videoWidth>0&&!v.paused:v.srcObject?.getAudioTracks().some(tr=>tr.readyState==="live"))){
      return msg(t("पहले मेहमान को जोड़ें और उनकी फ़ीड आने दें।","Wait for your guest’s feed before recording."));
    }
  }
  $("record").disabled = true;
  $("leave").disabled = true;
  try {
    if ($("source").selectedIndex === 1) mix = composite();
    let source = mix?.stream || stream;
    let video = source.getVideoTracks().length,
      kind = video ? "video" : "audio";
    let mime = [kind + "/webm", kind + "/mp4"].find((x) =>
      MediaRecorder.isTypeSupported(x),
    );
    let r = new MediaRecorder(source, mime ? { mimeType: mime } : {}),
      clip = {
        id: Date.now(),
        name: mine.name + (mix ? " · 720p Mix" : ""),
        mime: r.mimeType,
        notes: "",
        duration: 0,
      };
    let index = 0,
      chain = Promise.resolve(),
      done,
      failed = false;
    r.finished = new Promise((resolve) => (done = resolve));
    r.ondataavailable = (e) => {
      if (!e.data.size) return;
      const seq = index++;
      chain = chain
        .then(async () => {
          let buf = await e.data.arrayBuffer();
          clip.mime = e.data.type || r.mimeType;
          clip.duration = Date.now() - clip.id;
          clip.notes = $("notes").value;
          await work("parts", (s) => s.put(buf, [clip.id, seq]));
          await put(clip);
        })
        .catch(() => {
          failed = true;
          fault();
          if (r.state === "recording") r.stop();
        });
    };
    r.onerror = () => {
      failed = true;
      fault();
    };
    r.onstop = async () => {
      clearInterval(tick);
      mix?.close();
      await chain;
      clip.notes = $("notes").value;
      try {
        await put(clip);
      } catch {
        failed = true;
      }
      rec = null;
      signal(false);
      $("record").disabled = false;
      if (failed || !index) fault();
      else msg(t("इस डिवाइस पर सहेजा गया", "Saved on this device"));
      done();
    };
    await put(clip);
    r.start(2500);
    rec = r;
    started = Date.now();
    $("clock").textContent = "00:00";
    tick = setInterval(
      () => ($("clock").textContent = fmt(Date.now() - started)),
      500,
    );
    signal(true);
  } catch {
    mix?.close();
    fault();
  } finally {
    $("record").disabled = false;
    $("leave").disabled = false;
  }
}
async function stopRec() {
  if (!rec) return;
  const r = rec;
  $("record").disabled = true;
  if (r.state !== "inactive") r.stop();
  await r.finished;
}
$("record").onclick = () => (rec ? stopRec() : startRec());
async function leave() {
  $("leave").disabled = true;
  await stopRec();
  session++;
  lock?.release();
  lock = null;
  bell?.close().catch(()=>{});bell=null;
  hostLink = null;
  links.clear();
  pending.clear();
  people.clear();
  calls.clear();
  peer?.destroy();
  peer = null;
  release();
  $("tiles").replaceChildren();
  $("leave").disabled = false;
  home();
}
$("leave").onclick = leave;
window.addEventListener("pagehide", () => {
  if (rec?.state === "recording") rec.stop();
  peer?.destroy();
  release();
});
window.addEventListener("pageshow", (e) => {
  if (e.persisted) location.reload();
});
async function getClip(c) {
  const parts = await work("parts", (s) => s.getAll(range(c.id)));
  if (!parts.length) throw Error();
  return new Blob(parts, { type: c.mime });
}
function link(blob) {
  const url = URL.createObjectURL(blob);
  urls.push(url);
  return url;
}
async function save(c, button) {
  const ext = c.mime.includes("mp4")
      ? c.mime.startsWith("audio")
        ? "m4a"
        : "mp4"
      : "webm",
    name = "Samvaad-" + c.id + "." + ext;
  button.disabled = true;
  try {
    if (window.Native) {
      if (!Native.begin(name, c.mime.split(";")[0])) throw Error();
      for (let i = 0; ; i++) {
        let buf = await work("parts", (s) => s.get([c.id, i]));
        if (!buf) {
          if (!i) throw Error();
          break;
        }
        for (let j = 0; j < buf.byteLength; j += 49152) {
          let part = new Uint8Array(buf.slice(j, j + 49152));
          if (!Native.write(btoa(String.fromCharCode(...part)))) throw Error();
        }
      }
      if (!Native.finish()) throw Error();
      msg("Downloads / " + name);
    } else {
      const blob = await getClip(c),
        a = document.createElement("a");
      a.href = link(blob);
      a.download = name;
      a.click();
    }
  } catch {
    window.Native?.cancel();
    fault();
  } finally {
    button.disabled = false;
  }
}
async function files() {
  urls.forEach((u) => URL.revokeObjectURL(u));
  urls = [];
  const list = $("files");
  list.replaceChildren();
  try {
    const all = await work("clips", (s) => s.getAll());
    $("count").textContent = all.length;
    for (const c of all.reverse()) {
      const f = el("article", list);
      f.className = "card";
      el("strong", f, c.name);
      el(
        "p",
        f,
        new Date(c.id).toLocaleString() +
          " · " +
          fmt(c.duration) +
          " · " +
          c.mime.split(";")[0],
      );
      let bar = el("div", f);
      bar.className = "line";
      btn(bar, "play", async () => {
        try {
          let v = f.querySelector("video");
          if (!v) {
            let blob = await getClip(c);
            v = el("video", f);
            v.controls = true;
            v.playsInline = true;
            v.src = link(blob);
          }
          await v.play();
        } catch {
          fault();
        }
      });
      const b = btn(bar, "download", () => save(c, b), w[11]);
      btn(bar, "trash-2", async () => {
        if (!confirm(t("रिकॉर्डिंग मिटाएँ?", "Delete recording?"))) return;
        await work("parts", (s) => s.delete(range(c.id)));
        await work("clips", (s) => s.delete(c.id));
        files();
      });
      if (c.notes) el("pre", f, c.notes);
    }
  } catch {
    fault();
  }
}
home();
if (
  "serviceWorker" in navigator &&
  location.protocol === "https:" &&
  !window.Native
)
  navigator.serviceWorker.register("./sw.js").catch(() => {});
