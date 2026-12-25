const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)],today=()=>new Date().toISOString().slice(0,10);
const seed={profile:{name:"",birthDate:"",gender:"",heightCm:"",weightKg:"",sound:true,habitReminder:false,reminderStart:"08:00",reminderEnd:"21:00"},habits:[{id:1,name:"Peregangan ringan",time:"06:00",cat:"Olahraga"},{id:2,name:"Sarapan",time:"07:00",cat:"Nutrisi"},{id:3,name:"Istirahat makan siang",time:"12:00",cat:"Nutrisi"},{id:4,name:"Jeda bergerak",time:"15:00",cat:"Aktivitas"}],days:{},meals:[],weights:[],measurements:[],journals:[],read:[]};

const DB_NAME="langkahku_persist",DB_STORE="snapshots",DB_KEY="main";
function openDataDB(){
 return new Promise((resolve,reject)=>{
  if(!("indexedDB" in window)){reject(new Error("IndexedDB tidak tersedia"));return}
  const req=indexedDB.open(DB_NAME,1);
  req.onupgradeneeded=()=>{const db=req.result;if(!db.objectStoreNames.contains(DB_STORE))db.createObjectStore(DB_STORE)};
  req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);
 });
}
async function readDurableSnapshot(){
 const db=await openDataDB();
 return new Promise((resolve,reject)=>{
  const tx=db.transaction(DB_STORE,"readonly"),req=tx.objectStore(DB_STORE).get(DB_KEY);
  req.onsuccess=()=>{db.close();resolve(req.result||null)};
  req.onerror=()=>{db.close();reject(req.error)};
 });
}
async function writeDurableSnapshot(snapshot){
 try{
  const db=await openDataDB();
  await new Promise((resolve,reject)=>{
   const tx=db.transaction(DB_STORE,"readwrite");
   tx.objectStore(DB_STORE).put(snapshot,DB_KEY);
   tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);
  });
  db.close();return true;
 }catch(e){console.warn("Backup IndexedDB gagal",e);return false}
}
function validData(x){return !!(x&&typeof x==="object"&&(x.profile||x.habits))}
function normalizeData(x){return {...seed,...x,profile:{...seed.profile,...x.profile},measurements:x.measurements||[],read:x.read||[],habits:Array.isArray(x.habits)?x.habits:seed.habits,days:x.days||{},meals:x.meals||[],weights:x.weights||[],journals:x.journals||[]}}
function localSnapshot(){
 for(const key of ["sehatku_v2","langkahku_data_backup","langkahku_data"]){
  try{const raw=localStorage.getItem(key);if(!raw)continue;const x=JSON.parse(raw);if(validData(x))return {data:normalizeData(x),savedAt:localStorage.getItem("langkahku_last_saved")||""}}catch(e){console.warn("Snapshot lokal gagal dibaca",key,e)}
 }
 return null;
}
async function recoverDataBeforeRender(){
 const local=localSnapshot();
 let durable=null;
 try{durable=await readDurableSnapshot()}catch(e){console.warn("IndexedDB belum tersedia",e)}
 const chosen=(durable&&validData(durable.data)&&(!local||String(durable.savedAt||"")>String(local.savedAt||"")))?durable:local;
 if(chosen&&validData(chosen.data))data=normalizeData(chosen.data);
 // Migrate the recovered version to both stores before rendering.
 const payload=JSON.stringify(data),stamp=(chosen&&chosen.savedAt)||new Date().toISOString();
 try{localStorage.setItem("sehatku_v2",payload);localStorage.setItem("langkahku_data_backup",payload);localStorage.setItem("langkahku_last_saved",stamp)}catch(e){console.warn("LocalStorage penuh; IndexedDB tetap menjadi penyimpanan utama",e)}
 await writeDurableSnapshot({data,savedAt:stamp});
}

let data=load(),activeDay=today(),reminderTimer=null,breathTimer=null,breathStep=0,selectedCategory="Semua";
function load(){
 const keys=["sehatku_v2","langkahku_data_backup","langkahku_data"];
 for(const key of keys){try{const raw=localStorage.getItem(key);if(!raw)continue;const x=JSON.parse(raw);if(x&&typeof x==="object"&&(x.profile||x.habits)){return {...seed,...x,profile:{...seed.profile,...x.profile},measurements:x.measurements||[],read:x.read||[],habits:x.habits||seed.habits}}}catch(e){console.warn("Data tidak terbaca dari",key,e)}}
 return structuredClone(seed)
}
function save(){
 try{
  const payload=JSON.stringify(data),stamp=new Date().toISOString();
  // IndexedDB stores a durable copy and supports larger records than LocalStorage.
  writeDurableSnapshot({data:JSON.parse(payload),savedAt:stamp});
  try{
   localStorage.setItem("sehatku_v2",payload);
   if(payload.length<3500000)localStorage.setItem("langkahku_data_backup",payload);
   localStorage.setItem("langkahku_last_saved",stamp);
  }catch(localError){console.warn("LocalStorage tidak cukup; salinan IndexedDB tetap dicoba",localError)}
  renderAll();return true
 }catch(e){console.error("Gagal menyimpan data",e);toast("Data belum berhasil disimpan. Ekspor backup dan periksa ruang penyimpanan.");return false}
}
function day(){data.days[activeDay]??={done:[]};return data.days[activeDay]}
function esc(s){return String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}
function toast(t){let x=$("#toast");x.textContent=t;x.classList.add("show");setTimeout(()=>x.classList.remove("show"),2300)}
let audioCtx=null;function clickSound(){if(!data.profile.sound)return;try{audioCtx??=new(window.AudioContext||window.webkitAudioContext)();let o=audioCtx.createOscillator(),g=audioCtx.createGain();o.type="sine";o.frequency.setValueAtTime(640,audioCtx.currentTime);o.frequency.exponentialRampToValueAtTime(420,audioCtx.currentTime+.055);g.gain.setValueAtTime(.045,audioCtx.currentTime);g.gain.exponentialRampToValueAtTime(.001,audioCtx.currentTime+.07);o.connect(g);g.connect(audioCtx.destination);o.start();o.stop(audioCtx.currentTime+.075)}catch{}}
document.addEventListener("click",e=>{if(e.target.closest("button"))clickSound()});
function go(id){$$(".page").forEach(p=>p.classList.toggle("active",p.id===id));$$("[data-page]").forEach(b=>b.classList.toggle("active",b.dataset.page===id));window.scrollTo({top:0,behavior:"smooth"});if(id==="insights")renderInsights()}
document.addEventListener("click",e=>{let b=e.target.closest("[data-page]");if(b)go(b.dataset.page)});
function renderAll(){renderHome();renderHomeLessons();renderHabits();renderNutrition();renderJournal();renderInsights();renderSettings()}
function renderHome(){let d=day(),done=d.done.length,total=data.habits.length;$("#topDate").textContent=new Date().toLocaleDateString("id-ID",{weekday:"long",day:"numeric",month:"long",year:"numeric"});$("#longDate").textContent=new Date().toLocaleDateString("id-ID",{day:"numeric",month:"long",year:"numeric"});$("#greeting").textContent=`${new Date().getHours()<11?"Selamat pagi":new Date().getHours()<15?"Selamat siang":new Date().getHours()<18?"Selamat sore":"Selamat malam"}${data.profile.name?", "+data.profile.name:""}!`;$("#profileInitial").textContent=(data.profile.name||"U").slice(0,1).toUpperCase();$("#habitValue").textContent=done;$("#habitTotal").textContent="/ "+total+" aktivitas";$("#habitBar").style.width=(total?done/total*100:0)+"%";$("#learnValue").textContent=data.read.length;$("#homeHabits").innerHTML=data.habits.slice().sort((a,b)=>a.time.localeCompare(b.time)).map(h=>`<div class="home-habit"><span class="habit-time">${h.time}</span><span class="habit-label">${esc(h.name)}</span><span class="habit-category">${esc(h.cat)}</span><button class="check-btn ${d.done.includes(h.id)?"done":""}" onclick="toggleHabit(${h.id})">${d.done.includes(h.id)?'<i class="bi bi-check"></i>':''}</button></div>`).join("")||'<div class="empty-state">Belum ada rutinitas. Tambahkan di menu Rutinitas.</div>';$("#heroMessage").textContent=done===total&&total?"Kamu sudah menuntaskan semua aktivitas terjadwal. Beri apresiasi pada dirimu.":"Tidak perlu mengejar sempurna. Pilih satu kebiasaan kecil dan lakukan."}
function renderHomeLessons(){const el=$("#homeLessons");if(!el||!Array.isArray(lessons))return;$("#learnValue").textContent=data.read.length;$("#lessonProgressLabel").textContent=`${data.read.length} dari ${lessons.length} materi sudah dipelajari`;const chosen=lessons.slice(0,6);el.innerHTML=chosen.map(l=>`<article class="home-lesson-card"><span class="lesson-tag">${esc(l.cat.toUpperCase())}</span><b>${esc(l.title)}</b><p>${esc(l.body)}</p><button class="link-btn" onclick="readLesson(${l.id})">Baca materi <i class="bi bi-arrow-right"></i></button></article>`).join("")||'<div class="empty-state">Materi sedang disiapkan.</div>'}
function toggleHabit(id){let a=day().done;a.includes(id)?a.splice(a.indexOf(id),1):a.push(id);save()}
window.toggleHabit=toggleHabit;
function renderHabits(){let d=day();let dates=Array.from({length:7},(_,i)=>{let x=new Date();x.setDate(x.getDate()-3+i);return x});$("#daySelector").innerHTML=dates.map(x=>{let k=x.toISOString().slice(0,10);return `<button class="day-chip ${activeDay===k?"active":""}" data-day="${k}">${x.toLocaleDateString("id-ID",{weekday:"short"})}<br><b>${x.getDate()}</b></button>`}).join("");$$("[data-day]").forEach(b=>b.onclick=()=>{activeDay=b.dataset.day;renderHabits()});let done=d.done.length;$("#routineSummary").textContent=`${done} dari ${data.habits.length} aktivitas selesai pada ${activeDay===today()?"hari ini":new Date(activeDay+"T12:00:00").toLocaleDateString("id-ID",{day:"numeric",month:"long"})}. Jadwal berlaku sebagai rutinitas harian.`;$("#habitList").innerHTML=data.habits.slice().sort((a,b)=>a.time.localeCompare(b.time)).map(h=>`<div class="timeline-item"><span class="timeline-time">${h.time}</span><div class="timeline-content"><b>${esc(h.name)}</b><small>${esc(h.cat)} · Setiap hari</small></div><div class="timeline-tools"><button class="check-btn ${d.done.includes(h.id)?"done":""}" onclick="toggleHabit(${h.id})">${d.done.includes(h.id)?'<i class="bi bi-check"></i>':''}</button><button class="tiny-icon" onclick="editHabit(${h.id})"><i class="bi bi-pencil"></i></button><button class="tiny-icon" onclick="deleteHabit(${h.id})"><i class="bi bi-trash"></i></button></div></div>`).join("")||'<div class="empty-state">Belum ada aktivitas.</div>'}
function modal(title,html){$("#modalTitle").textContent=title;$("#modalBody").innerHTML=html;$("#modal").classList.add("show")}
function closeModal(){$("#modal").classList.remove("show");if(typeof stopTrackCamera==="function")stopTrackCamera()}
$("#closeModal").onclick=closeModal;$("#modal").onclick=e=>{if(e.target.id==="modal")closeModal()};
function habitForm(h={}){modal(h.id?"Edit rutinitas":"Tambah rutinitas",`<form id="habitForm"><label>Nama aktivitas<input name="name" required value="${esc(h.name||"")}" placeholder="Contoh: Jalan kaki 15 menit"></label><div class="form-grid"><label>Waktu<input name="time" type="time" required value="${h.time||"06:00"}"></label><label>Kategori<select name="cat">${["Nutrisi","Olahraga","Aktivitas","Pemulihan","Kebersihan","Mental","Lainnya"].map(x=>`<option ${h.cat===x?"selected":""}>${x}</option>`)}</select></label></div><button class="primary-btn">Simpan aktivitas</button>${h.id?'<button type="button" class="danger-btn" id="deleteInModal">Hapus aktivitas</button>':""}</form>`);$("#habitForm").onsubmit=e=>{e.preventDefault();let f=new FormData(e.target),v={id:h.id||Date.now(),name:f.get("name").trim(),time:f.get("time"),cat:f.get("cat")};if(h.id)data.habits=data.habits.map(x=>x.id===h.id?v:x);else data.habits.push(v);closeModal();save();toast("Rutinitas disimpan")};if(h.id)$("#deleteInModal").onclick=()=>{if(confirm("Hapus rutinitas ini?")){data.habits=data.habits.filter(x=>x.id!==h.id);closeModal();save()}}}
$("#addHabit").onclick=()=>habitForm();window.editHabit=id=>habitForm(data.habits.find(h=>h.id===id));window.deleteHabit=id=>{if(confirm("Hapus aktivitas ini?")){data.habits=data.habits.filter(h=>h.id!==id);save()}};
function renderNutrition(){$("#mealList").innerHTML=data.meals.filter(m=>m.date===today()).map(m=>record("bi-egg-fried",m.name,m.time,m.note)).join("")||'<div class="empty-state">Belum ada makanan dicatat hari ini.</div>'}
function record(icon,title,meta,note=""){return `<div class="record-item"><span class="record-icon"><i class="bi ${icon}"></i></span><div class="record-copy"><b>${esc(title)}</b><small>${esc(meta)}${note?" · "+esc(note):""}</small></div></div>`}

function addMeal(){modal("Catat makanan",`<form id="mealForm"><label>Nama makanan / minuman<input name="name" required placeholder="Contoh: nasi, telur, sayur"></label><div class="form-grid"><label>Waktu<input name="time" type="time" value="${new Date().toTimeString().slice(0,5)}"></label><label>Jenis<select name="kind"><option>Sarapan</option><option>Makan siang</option><option>Makan malam</option><option>Camilan</option><option>Minuman</option></select></label></div><label>Catatan (opsional)<input name="note" placeholder="Porsi, bahan, dll."></label><button class="primary-btn">Simpan catatan</button></form>`);$("#mealForm").onsubmit=e=>{e.preventDefault();let f=new FormData(e.target);data.meals.unshift({name:f.get("name"),time:f.get("time")+" · "+f.get("kind"),note:f.get("note"),date:today()});closeModal();save();toast("Makanan dicatat")}}
$("#addMeal").onclick=addMeal;

function renderJournal(){$("#journalHistory").innerHTML=data.journals.slice(0,30).map(j=>record(j.type==="Mood"?"bi-emoji-smile":j.type==="Gejala"?"bi-clipboard2-pulse":j.type==="Obat"?"bi-capsule":"bi-journal-text",j.type,j.date,j.text)).join("")||'<div class="empty-state">Belum ada jurnal kesehatan.</div>';$("#journalDate").value=today()}
$$("[data-journal]").forEach(b=>b.onclick=()=>{$("#journalType").value=b.dataset.journal;$("#journalText").focus()});
$("#journalForm").onsubmit=e=>{e.preventDefault();data.journals.unshift({type:$("#journalType").value,date:$("#journalDate").value,text:$("#journalText").value.trim()});$("#journalText").value="";save();toast("Jurnal disimpan")};
const topics=[
["Dasar kesehatan","Membangun rutinitas sehat","Kesehatan didukung oleh kebiasaan yang saling berkaitan: makan beragam, aktivitas fisik, tidur cukup, kebersihan, dan hubungan sosial yang baik.","Pilih satu kebiasaan kecil untuk dimulai minggu ini."],
["Nutrisi","Panduan Isi Piringku","Panduan Isi Piringku mendorong porsi makanan pokok, lauk berprotein, sayur, dan buah yang seimbang. Kebutuhan tiap orang dapat berbeda.","Tambahkan variasi sayur dan sumber protein dalam menu."],
["Hidrasi","Memahami kebutuhan cairan","Air berperan dalam pengaturan suhu, pencernaan, dan fungsi tubuh. Kebutuhan cairan dipengaruhi cuaca, aktivitas, usia, serta kondisi kesehatan.","Minum berkala; jangan memaksakan target yang tidak sesuai kondisi medis."],
["Olahraga","Rekomendasi aktivitas fisik dewasa","WHO merekomendasikan orang dewasa melakukan 150–300 menit aktivitas aerobik intensitas sedang per minggu atau 75–150 menit intensitas berat, serta latihan penguatan otot.","Mulai dari durasi pendek dan tingkatkan bertahap sesuai kemampuan."],
["Tidur","Tidur cukup untuk pemulihan","Orang dewasa umumnya dianjurkan tidur setidaknya tujuh jam per malam. Tidur mendukung konsentrasi, suasana hati, dan pemulihan tubuh.","Buat jadwal tidur konsisten dan kurangi layar sebelum tidur."],
["Mental","Mengelola stres harian","Stres dapat memengaruhi pikiran, emosi, dan tubuh. Mengenali pemicu dan tanda kelelahan dapat membantu menentukan kapan perlu jeda atau dukungan.","Ambil jeda singkat, bercerita kepada orang tepercaya, atau cari bantuan profesional."],
["Kebersihan","Cuci tangan yang benar","Mencuci tangan dengan sabun dan air mengalir membantu mengurangi penyebaran kuman penyebab penyakit.","Cuci tangan sebelum makan dan setelah dari toilet."],
["Pencegahan","Pemeriksaan kesehatan berkala","Pemeriksaan membantu mengenali faktor risiko lebih dini. Jenis dan frekuensi pemeriksaan sebaiknya disesuaikan dengan usia, riwayat, dan saran tenaga kesehatan.","Diskusikan skrining yang tepat dengan fasilitas kesehatan."],
["Pertolongan pertama","Menangani luka kecil","Luka kecil dapat dibersihkan dengan air bersih mengalir. Tutup menggunakan perban bersih. Luka dalam atau perdarahan yang tidak berhenti membutuhkan pertolongan medis.","Cari bantuan jika luka dalam, kotor, atau menunjukkan tanda infeksi."],
["Jantung","Menjaga kesehatan jantung","Aktivitas fisik, pola makan seimbang, tidak merokok, dan pemeriksaan faktor risiko membantu menjaga kesehatan jantung.","Pilih aktivitas yang dapat dilakukan konsisten."],
["Nutrisi","Membaca label gizi","Label pangan membantu membandingkan kandungan energi, gula, garam/natrium, lemak, dan ukuran sajian.","Perhatikan ukuran sajian, bukan hanya angka per kemasan."],
["Olahraga","Pemanasan dan pendinginan","Pemanasan bertahap membantu tubuh bersiap bergerak. Pendinginan membantu menurunkan intensitas aktivitas secara perlahan.","Mulai dengan gerak ringan dan hentikan jika muncul nyeri atau pusing."],
["Tidur","Menciptakan lingkungan tidur","Kamar yang nyaman, gelap, tenang, dan suhu sesuai dapat membantu tidur lebih baik.","Jauhkan notifikasi dan buat rutinitas tenang sebelum tidur."],
["Mental","Mengenali kelelahan","Kelelahan dapat muncul sebagai sulit fokus, mudah tersinggung, atau energi menurun. Istirahat dan pengaturan beban aktivitas penting.","Jika kelelahan berkepanjangan, konsultasikan ke tenaga kesehatan."],
["Pencegahan","Menggunakan obat secara aman","Gunakan obat sesuai petunjuk kemasan atau tenaga kesehatan. Hindari menggandakan dosis dan jangan berbagi obat resep.","Tanyakan apoteker atau dokter bila ragu."],
["Hidrasi","Hidrasi saat aktivitas","Saat beraktivitas atau cuaca panas, tubuh dapat kehilangan cairan lebih banyak melalui keringat.","Minum sesuai rasa haus dan kebutuhan; ikuti anjuran klinis jika ada pembatasan cairan."],
["Aktivitas","Mengurangi duduk terlalu lama","Duduk lama dapat dikurangi dengan jeda berdiri dan bergerak ringan secara berkala.","Pasang pengingat untuk berdiri dan peregangan singkat."],
["Nutrisi","Pentingnya serat","Serat dari sayur, buah, kacang-kacangan, dan biji-bijian mendukung pencernaan.","Tambahkan sumber serat secara bertahap dan cukupkan cairan."],
["Kebersihan","Kesehatan gigi dan mulut","Menyikat gigi dua kali sehari dengan pasta gigi berfluorida dan pemeriksaan gigi berkala membantu menjaga kesehatan mulut.","Jadwalkan pemeriksaan gigi sesuai kebutuhan."],
["Pertolongan pertama","Tanda bahaya yang perlu bantuan","Nyeri dada berat, sesak napas berat, pingsan, tanda stroke mendadak, atau perdarahan berat memerlukan pertolongan darurat.","Hubungi layanan darurat setempat; jangan menunda mencari bantuan."]
];
const moreTitles=["Membuat target minum realistis","Memilih camilan bernutrisi","Makan dengan penuh kesadaran","Menjaga keamanan makanan","Mengenal protein dan fungsinya","Membatasi minuman berpemanis","Mengatur pola makan saat sibuk","Jalan kaki untuk pemula","Latihan kekuatan dasar","Mengenal intensitas olahraga","Memilih alas kaki yang nyaman","Olahraga di cuaca panas","Istirahat setelah latihan","Menjaga postur saat bekerja","Membuat rutinitas tidur","Membatasi kafein menjelang tidur","Mengelola paparan layar malam","Mengenali tanda dehidrasi","Menjaga kesehatan mata","Etika batuk dan bersin","Vaksinasi dan pencegahan penyakit","Mengenal tekanan darah","Mengenal gula darah","Berhenti merokok","Menjaga kesehatan tulang","Pentingnya vitamin dan mineral","Mengenal anemia secara umum","Mempersiapkan konsultasi dokter","Mencatat gejala dengan jelas","Menyimpan obat dengan aman","Menjaga kebersihan lingkungan","Mencegah cedera saat mengangkat beban","Mengatur waktu istirahat","Kembali beraktivitas setelah sakit","Membangun dukungan sosial","Membuat jurnal rasa syukur","Mengenali batas kemampuan tubuh","Membaca informasi kesehatan secara kritis","Waspada klaim suplemen berlebihan","Pertolongan awal mimisan","Pertolongan awal terkilir","Mengenali tanda infeksi luka","Keselamatan saat bersepeda","Kesehatan saat bekerja shift","Pentingnya pemeriksaan gigi","Menjaga kebugaran seiring usia","Membangun konsistensi tanpa perfeksionisme","Mempersiapkan kotak P3K di rumah","Menjaga hidrasi saat bepergian","Mengenali alergi","Kesehatan kulit dasar","Mengenali tanda kelelahan akibat panas","Menjaga pola makan beragam","Mengelola stres sebelum tidur","Menjaga kesehatan punggung","Aktivitas fisik bersama keluarga","Mengenali gejala stroke","Mengenali gejala serangan jantung","Kapan demam perlu diperiksa","Memahami hasil pemeriksaan kesehatan","Menggunakan suplemen dengan bijak","Mencegah penyakit menular","Mencuci bahan makanan dengan aman","Membuat rencana aktivitas mingguan","Membangun kebiasaan sehat di tempat kerja","Menjaga kebersihan tangan di perjalanan","Pentingnya waktu pemulihan","Mengatur intensitas latihan","Mengenal lemak sehat","Membatasi konsumsi garam","Mengenal kebutuhan energi","Makan teratur saat jadwal padat","Menjaga kesehatan mental saat lelah","Teknik napas perlahan","Mengurangi konsumsi alkohol","Mendapatkan sinar matahari dengan aman","Mengenali tanda kurang tidur","Menjaga keseimbangan aktivitas dan istirahat","Mengenal pertolongan darurat","Memilih sumber informasi medis tepercaya","Membuat catatan kesehatan pribadi"];
moreTitles.forEach((t,i)=>topics.push([["Nutrisi","Olahraga","Tidur","Mental","Hidrasi","Pencegahan","Kebersihan","Pertolongan pertama"][i%8],t,`Materi pengantar mengenai ${t.toLowerCase()}. Setiap orang memiliki kebutuhan yang berbeda, sehingga kebiasaan perlu disesuaikan dengan kondisi tubuh dan kemampuan masing-masing.`, "Lakukan perubahan bertahap. Bila memiliki kondisi kesehatan tertentu, minta arahan tenaga kesehatan."]));
const lessons=topics.map((x,i)=>({id:i+1,cat:x[0],title:x[1],body:x[2],tip:x[3]}));
function renderLessons(){let q=$("#lessonSearch").value.toLowerCase(),cats=["Semua",...new Set(lessons.map(x=>x.cat))];$("#lessonFilters").innerHTML=cats.map(c=>`<button class="${selectedCategory===c?"active":""}" data-cat="${esc(c)}">${esc(c)}</button>`).join("");$$("[data-cat]").forEach(b=>b.onclick=()=>{selectedCategory=b.dataset.cat;renderLessons()});let arr=lessons.filter(l=>(selectedCategory==="Semua"||l.cat===selectedCategory)&&(l.title+" "+l.cat).toLowerCase().includes(q));$("#lessonList").innerHTML=arr.map(l=>`<article class="lesson-card"><span class="lesson-tag">${esc(l.cat.toUpperCase())}</span><h3>${esc(l.title)}</h3><p>${esc(l.body)}</p><button onclick="readLesson(${l.id})">${data.read.includes(l.id)?"Baca lagi":"Pelajari materi"} <i class="bi bi-arrow-right"></i></button></article>`).join("")||'<div class="empty-state">Materi tidak ditemukan.</div>'}
$("#lessonSearch").oninput=renderLessons;window.readLesson=id=>{let l=lessons.find(x=>x.id===id);modal(l.title,`<div class="lesson-tag">${esc(l.cat.toUpperCase())}</div><p style="font-size:12px;line-height:1.8;color:#70837b;margin:14px 0">${esc(l.body)}</p><div class="info-note"><i class="bi bi-lightbulb"></i><span>${esc(l.tip)}</span></div><p class="fine-print">Materi edukasi umum, bukan diagnosis atau pengganti konsultasi medis. Sumber rujukan yang disarankan: WHO, Kementerian Kesehatan RI, dan fasilitas kesehatan.</p><button class="primary-btn" id="markRead">Tandai sudah dibaca</button>`);$("#markRead").onclick=()=>{if(!data.read.includes(id))data.read.push(id);closeModal();save();toast("Materi ditandai sudah dibaca")}};
function renderInsights(){
 const dates=Array.from({length:7},(_,i)=>{let d=new Date();d.setDate(d.getDate()-6+i);return d.toISOString().slice(0,10)});
 const vals=dates.map(k=>(data.days[k]?.done||[]).length),max=Math.max(1,...vals);
 $("#totalLessons").textContent=data.read.length;
 $("#todayRoutineCount").textContent=`${day().done.length}/${data.habits.length}`;
 $("#habitChart").innerHTML=dates.map((k,i)=>`<div class="bar-col"><span style="height:${Math.max(3,vals[i]/max*100)}%"></span><small>${new Date(k+"T12:00:00").toLocaleDateString("id-ID",{weekday:"short"})}</small></div>`).join("");
 $("#insightRows").innerHTML=[
  ["Rutinitas aktif",data.habits.length+" aktivitas"],
  ["Rutinitas selesai hari ini",day().done.length+" aktivitas"],
  ["Materi sudah dipelajari",data.read.length+" materi"],
  ["Jurnal kesehatan",data.journals.length+" catatan"],
  ["Catatan makanan",data.meals.length+" catatan"]
 ].map(x=>`<div class="insight-row"><span>${x[0]}</span><b>${x[1]}</b></div>`).join("");
}

function download(content,name,type){let a=document.createElement("a"),u=URL.createObjectURL(new Blob([content],{type}));a.href=u;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(u),1000)}
function bmiValue(h,w){if(!h||!w)return null;return w/((h/100)**2)}
function renderBody(){let p=data.profile,h=+p.heightCm,w=+p.weightKg,bmi=bmiValue(h,w);$("#bodySummary").innerHTML=`<div class="body-summary-grid"><div><small>TINGGI BADAN</small><b>${h?h+" cm":"Belum diisi"}</b></div><div><small>BERAT BADAN</small><b>${w?w+" kg":"Belum diisi"}</b></div><div><small>INDEKS MASSA TUBUH</small><b>${bmi?bmi.toFixed(1):"—"}</b></div></div><p class="tiny-note">IMT hanya alat skrining umum untuk orang dewasa, bukan diagnosis dan tidak menggambarkan seluruh kondisi kesehatan.</p>`;let rows=data.measurements.slice(0,12).reverse();$("#measurementHistory").innerHTML=data.measurements.slice(0,12).map(m=>record("bi-rulers",`${m.height?m.height+" cm":"—"} · ${m.weight?m.weight+" kg":"—"}`,m.date,m.note)).join("")||'<div class="empty-state">Belum ada riwayat pengukuran.</div>';let max=Math.max(1,...rows.map(x=>x.weight||0)),maxH=Math.max(1,...rows.map(x=>x.height||0));$("#bodyChart").innerHTML=rows.length?`<b class="chart-subtitle">Berat badan (kg)</b><div class="body-chart-bars">${rows.map(m=>`<div class="body-bar"><span style="height:${Math.max(8,(m.weight||0)/max*100)}%" title="${m.weight||"—"} kg"></span><small>${new Date(m.date+"T12:00:00").toLocaleDateString("id-ID",{day:"numeric",month:"short"})}</small></div>`).join("")}</div><b class="chart-subtitle">Tinggi badan (cm)</b><div class="body-chart-bars">${rows.map(m=>`<div class="body-bar"><span style="height:${Math.max(8,(m.height||0)/maxH*100)}%" title="${m.height||"—"} cm"></span><small>${new Date(m.date+"T12:00:00").toLocaleDateString("id-ID",{day:"numeric",month:"short"})}</small></div>`).join("")}</div><small class="tiny-note">Grafik mengikuti pengukuran yang kamu simpan.</small>`:'<div class="empty-state">Grafik akan muncul setelah kamu mencatat pengukuran.</div>'}
function renderSettings(){let p=data.profile;$("#userName").value=p.name||"";$("#birthDate").value=p.birthDate||"";$("#gender").value=p.gender||"";$("#heightCm").value=p.heightCm||"";$("#weightKg").value=p.weightKg||"";$("#soundSetting").checked=p.sound;$("#habitReminder").checked=p.habitReminder;$("#reminderStart").value=p.reminderStart;$("#reminderEnd").value=p.reminderEnd;renderBody()}
$("#profileForm").onsubmit=e=>{e.preventDefault();let p=data.profile;p.name=$("#userName").value.trim();p.birthDate=$("#birthDate").value;p.gender=$("#gender").value;p.heightCm=+$("#heightCm").value||"";p.weightKg=+$("#weightKg").value||"";if(p.heightCm||p.weightKg)data.measurements.unshift({height:p.heightCm,weight:p.weightKg,date:today(),note:"Pembaruan profil"});save();toast("Profil tubuh disimpan")};
$("#addMeasurement").onclick=()=>modal("Catat perkembangan tubuh",`<form id="measurementForm"><div class="form-grid"><label>Tinggi badan (cm)<input name="height" type="number" min="50" max="250" step="0.1" placeholder="Opsional"></label><label>Berat badan (kg)<input name="weight" type="number" min="10" max="400" step="0.1" placeholder="Opsional"></label></div><label>Tanggal pengukuran<input name="date" type="date" value="${today()}" required></label><label>Catatan<input name="note" placeholder="Contoh: pengukuran pagi hari"></label><button class="primary-btn">Simpan pengukuran</button></form>`);document.addEventListener("submit",e=>{if(e.target.id==="measurementForm"){e.preventDefault();let f=new FormData(e.target),h=+f.get("height")||"",w=+f.get("weight")||"";if(!h&&!w){toast("Isi tinggi atau berat badan");return}data.measurements.unshift({height:h,weight:w,date:f.get("date"),note:f.get("note")});if(h)data.profile.heightCm=h;if(w)data.profile.weightKg=w;closeModal();save();toast("Pengukuran tersimpan")}});
["soundSetting","habitReminder"].forEach(id=>$("#"+id).onchange=()=>{data.profile[{soundSetting:"sound",habitReminder:"habitReminder"}[id]]=$("#"+id).checked;save();if(id!=="soundSetting")scheduleReminders()});["reminderStart","reminderEnd"].forEach(id=>$("#"+id).onchange=()=>{data.profile[id]=$("#"+id).value;save();scheduleReminders()});
async function requestNotifications(){if(!("Notification"in window)){toast("Browser tidak mendukung notifikasi");return}let p=await Notification.requestPermission();toast(p==="granted"?"Izin notifikasi diberikan":"Izin notifikasi belum aktif")}
$("#notifyBtn").onclick=requestNotifications;$("#requestNotify").onclick=requestNotifications;
function notify(title,body){if("Notification"in window&&Notification.permission==="granted"&&document.visibilityState==="visible"===false)new Notification(title,{body,icon:"./icon.svg"})}
function scheduleReminders(){clearInterval(reminderTimer);reminderTimer=setInterval(()=>{let p=data.profile,now=new Date(),hm=now.toTimeString().slice(0,5);if(hm<p.reminderStart||hm>p.reminderEnd)return;let stamp=now.toISOString().slice(0,16);if(p.habitReminder){let h=data.habits.find(x=>x.time===hm);if(h&&localStorage.getItem("habit-reminder-"+h.id)!==today()){notify("Pengingat rutinitas",h.name);localStorage.setItem("habit-reminder-"+h.id,today())}}},30000)}
$("#soundToggle").onclick=()=>{data.profile.sound=!data.profile.sound;$("#soundSetting").checked=data.profile.sound;$("#soundToggle").innerHTML=`<i class="bi bi-volume-${data.profile.sound?"up":"mute"}"></i>`;save();toast(data.profile.sound?"Suara klik aktif":"Suara klik dimatikan")};
$("#exportData").onclick=()=>download(JSON.stringify(data,null,2),"backup-langkahku.json","application/json");$("#importData").onchange=e=>{let f=e.target.files[0];if(!f)return;let r=new FileReader();r.onload=()=>{try{let x=JSON.parse(r.result);if(!x.profile||!x.habits)throw 0;data=normalizeData(x);save();toast("Backup berhasil dipulihkan")}catch{toast("File backup tidak valid")}};r.readAsText(f)};
$("#clearData").onclick=()=>{if(confirm("Hapus seluruh data LANGKAHKU dari perangkat ini? Pastikan sudah membuat backup.")){localStorage.removeItem("sehatku_v2");localStorage.removeItem("langkahku_data_backup");data=structuredClone(seed);save();openDataDB().then(db=>{const tx=db.transaction(DB_STORE,"readwrite");tx.objectStore(DB_STORE).delete(DB_KEY);tx.oncomplete=()=>db.close()}).catch(()=>{});toast("Data dihapus")}};
function reportText(){return `PROGRES LANGKAHKU\nTanggal: ${today()}\nRutinitas hari ini: ${day().done.length}/${data.habits.length}\nMateri dipelajari: ${data.read.length}\nJurnal kesehatan: ${data.journals.length}\nCatatan makanan: ${data.meals.length}`}
$("#shareReport").onclick=async()=>{let text=reportText();if(navigator.share){try{await navigator.share({title:"Progres LANGKAHKU",text})}catch{}}else{await navigator.clipboard?.writeText(text);toast("Ringkasan disalin")}};$("#printReport").onclick=$("#printSettings").onclick=()=>window.print();
$("#breathStart").onclick=()=>{if(breathTimer){clearInterval(breathTimer);breathTimer=null;$("#breathText").textContent="Siap?";$("#breathCircle").classList.remove("breathing");$("#breathStart").textContent="Mulai latihan 1 menit";return}let start=Date.now();breathStep=0;$("#breathStart").textContent="Hentikan latihan";breathTimer=setInterval(()=>{let elapsed=Math.floor((Date.now()-start)/1000),phase=elapsed%12,txt=phase<4?"Tarik napas":phase<6?"Tahan":"Hembuskan";$("#breathText").textContent=txt;$("#breathCircle").classList.toggle("breathing",phase<4);if(elapsed>=60){clearInterval(breathTimer);breathTimer=null;$("#breathText").textContent="Selesai";$("#breathStart").textContent="Ulangi latihan";$("#breathCircle").classList.remove("breathing")}},500)};
$("#importData").value="";
async function bootApp(){
 await recoverDataBeforeRender();
 renderAll();renderLessons();scheduleReminders();$("#soundToggle").innerHTML=`<i class="bi bi-volume-${data.profile.sound?"up":"mute"}"></i>`;
}
bootApp();
