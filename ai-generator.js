/* NASSER MATH — AI exam generation client */
async function nmLoadScript(src, test) {
  if (test && test()) return;
  const existing = [...document.scripts].find(s => s.src === src);
  if (!existing) {
    await new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = src; s.async = true; s.onload = resolve; s.onerror = () => reject(new Error("تعذر تحميل أداة قراءة الملف."));
      document.head.appendChild(s);
    });
  } else {
    for (let i = 0; i < 80 && !(test && test()); i++) await new Promise(r => setTimeout(r, 150));
  }
  if (test && !test()) throw new Error("لم تكتمل تهيئة أداة قراءة الملف.");
}
async function nmExtractFile(file, startPage, endPage, status) {
  const name = (file.name || "").toLowerCase();
  if (name.endsWith(".txt")) return await file.text();
  if (name.endsWith(".docx")) {
    status.textContent = "جارٍ استخراج النص من ملف Word…";
    await nmLoadScript("https://cdnjs.cloudflare.com/ajax/libs/mammoth/1.8.0/mammoth.browser.min.js", () => !!window.mammoth);
    const result = await window.mammoth.extractRawText({arrayBuffer: await file.arrayBuffer()});
    return result.value || "";
  }
  if (name.endsWith(".pdf")) {
    status.textContent = "جارٍ قراءة صفحات PDF المحددة…";
    await nmLoadScript("https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js", () => !!window.pdfjsLib);
    window.pdfjsLib.GlobalWorkerOptions.workerSrc = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
    const pdf = await window.pdfjsLib.getDocument({data: await file.arrayBuffer()}).promise;
    const first = Math.max(1, startPage), last = Math.min(pdf.numPages, Math.max(first, endPage));
    if (first > pdf.numPages) throw new Error("رقم صفحة البداية أكبر من عدد صفحات الملف.");
    let chunks = [];
    for (let p = first; p <= last; p++) {
      status.textContent = "جارٍ استخراج نص الصفحة " + p + " من " + last + "…";
      const page = await pdf.getPage(p), data = await page.getTextContent();
      chunks.push("\n[الصفحة " + p + "]\n" + data.items.map(x => x.str).join(" "));
    }
    const text = chunks.join("\n");
    if (text.replace(/\\s/g, "").length < 80) throw new Error("لم أجد نصًا قابلًا للاستخراج في صفحات PDF. يبدو أن الصفحات صور ممسوحة؛ يلزم تشغيل OCR لها.");
    return text;
  }
  if (file.type && file.type.startsWith("image/")) {
    status.textContent = "جارٍ تشغيل OCR للصورة باللغة العربية والإنجليزية…";
    await nmLoadScript("https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js", () => !!window.Tesseract);
    const result = await window.Tesseract.recognize(file, "ara+eng", {logger: m => { if (m.status === "recognizing text") status.textContent = "قراءة الصورة… " + Math.round((m.progress || 0) * 100) + "%"; }});
    return result.data.text || "";
  }
  throw new Error("نوع الملف غير مدعوم. استخدم PDF أو DOCX أو TXT أو صورة.");
}
function nmParseAIJSON(raw) {
  let s = String(raw || "").trim().replace(/^\uFEFF/, "");
  s = s.replace(/^\s*```(?:json)?\s*/i, "").replace(/\s*```\s*$/, "");
  const first = s.indexOf("{"), last = s.lastIndexOf("}");
  if (first >= 0 && last > first) s = s.slice(first, last + 1);
  return JSON.parse(s);
}
function nmAnswerIndex(answer, choices) {
  if (typeof answer === "number") return Math.max(0, Math.min(3, answer));
  const a = String(answer ?? "").trim().toLowerCase();
  const map = {"أ":0,"ا":0,"a":0,"أ)":0,"ب":1,"b":1,"ج":2,"c":2,"د":3,"d":3,"1":0,"2":1,"3":2,"4":3};
  if (Object.prototype.hasOwnProperty.call(map, a)) return map[a];
  const found = (choices || []).findIndex(x => String(x).trim() === a);
  return found >= 0 ? found : 0;
}
async function generateAIExam() {
  const btn = document.getElementById("aiGenerateBtn"), status = document.getElementById("aiGenerateStatus"), preview = document.getElementById("aiGeneratedPreview");
  const file = document.getElementById("aiMaterialFile").files[0];
  const pasted = document.getElementById("aiMaterialText").value.trim();
  const startPage = Math.max(1, Number(document.getElementById("aiStartPage").value) || 1);
  const endPage = Math.max(startPage, Number(document.getElementById("aiEndPage").value) || startPage);
  const mcqCount = Math.max(0, Math.min(60, Number(document.getElementById("aiMcqCount").value) || 0));
  const essayCount = Math.max(0, Math.min(30, Number(document.getElementById("aiEssayCount").value) || 0));
  if (!file && !pasted) { alert("ارفع ملف المادة أو الصق نصها أولًا."); return; }
  if (!mcqCount && !essayCount) { alert("حدد عددًا لأسئلة الاختيار أو الأسئلة المقالية."); return; }
  btn.disabled = true; preview.innerHTML = ""; status.className = "muted";
  try {
    let materialText = pasted;
    if (file) materialText += (materialText ? "\n\n" : "") + await nmExtractFile(file, startPage, endPage, status);
    if (materialText.trim().length < 80) throw new Error("النص المستخرج قصير جدًا. أضف محتوى أو اختر صفحات تحتوي على نص واضح.");
    status.textContent = "تم استخراج " + materialText.length.toLocaleString("ar-EG") + " حرفًا. جارٍ إنشاء الأسئلة والتحقق من الإجابات…";
    const response = await fetch("/api/generate", {
      method: "POST", headers: {"Content-Type":"application/json"},
      body: JSON.stringify({
        materialText, startPage, endPage, mcqCount, essayCount,
        level: document.getElementById("aiLevel").value,
        notes: document.getElementById("aiNotes").value.trim()
      })
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.error || "فشل طلب إنشاء الامتحان (" + response.status + ").");
    const exam = nmParseAIJSON(payload.result);
    if (!Array.isArray(exam.mcq) || !Array.isArray(exam.essay)) throw new Error("صيغة النتيجة غير مكتملة. أعد المحاولة.");
    const generatedMCQ = exam.mcq.map(q => {
      const opts = (q.choices || q.options || []).map(x => typeof x === "string" ? x.replace(/^[أبجد][)\-ـ.]\s*/, "") : String(x));
      if (!q.question || opts.length !== 4) throw new Error("أحد أسئلة الاختيار لا يحتوي على أربعة اختيارات.");
      return {text:q.question, opts, answer:nmAnswerIndex(q.answer, opts), mark:Number(q.marks || q.mark || 1), explanation:q.explanation || "", difficulty:q.difficulty || ""};
    });
    const generatedEssay = exam.essay.map(q => {
      if (!q.question) throw new Error("أحد الأسئلة المقالية بلا نص.");
      return {text:q.question, key:q.modelAnswer || q.answer || "", mark:Number(q.marks || q.mark || 2), difficulty:q.difficulty || ""};
    });
    if (generatedMCQ.length !== mcqCount || generatedEssay.length !== essayCount) {
      status.textContent = "تم التوليد، لكن عدد الأسئلة يختلف عن العدد المطلوب. راجع النتيجة قبل الحفظ.";
    } else status.textContent = "اكتمل إنشاء الامتحان بنجاح. راجع الأسئلة ونموذج الإجابة قبل الحفظ.";
    if (typeof draftMCQ !== "undefined") draftMCQ = generatedMCQ;
    if (typeof draftEssay !== "undefined") draftEssay = generatedEssay;
    if (typeof renderDrafts === "function") renderDrafts();
    const title = exam.title || document.getElementById("examName").value.trim() || "امتحان مولّد بالذكاء الاصطناعي";
    if (!document.getElementById("examName").value.trim()) document.getElementById("examName").value = title;
    const materialSelect = document.getElementById("examMaterial");
    if (materialSelect.value) {
      const saved = JSON.parse(localStorage.getItem("nm_materials") || "[]").find(x => String(x.id) === materialSelect.value);
      if (saved && !document.getElementById("examGrade").value) document.getElementById("examGrade").value = saved.grade || "";
    }
    const safe = value => typeof esc === "function" ? esc(value) : String(value ?? "").replace(/[&<>"]/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
    preview.innerHTML = '<div class="resultbox"><h3>' + safe(title) + '</h3><p>اختيار من متعدد: ' + generatedMCQ.length + ' · مقالي: ' + generatedEssay.length + '</p>' +
      '<h4>معاينة الأسئلة والإجابات</h4>' +
      generatedMCQ.map((q,i) => '<div class="ai-generated-question"><b>'+(i+1)+'. '+safe(q.text)+'</b><div>'+q.opts.map((o,j)=>'<div>'+("أبجد"[j])+') '+safe(o)+'</div>').join('')+'</div><div class="ai-answer">الإجابة الصحيحة: '+("أبجد"[q.answer])+(q.explanation?' — '+safe(q.explanation):'')+'</div></div>').join('') +
      generatedEssay.map((q,i) => '<div class="ai-generated-question"><b>مقالي '+(i+1)+'. '+safe(q.text)+'</b><div class="ai-answer">نموذج الإجابة: '+safe(q.key)+'</div></div>').join('') +
      '<div class="ai-preview-actions"><button class="btn" type="button" onclick="saveExam()">حفظ الامتحان المولّد</button><button class="btn secondary" type="button" onclick="printExam()">طباعة المسودة</button></div></div>';
    preview.scrollIntoView({behavior:"smooth",block:"nearest"});
  } catch (err) {
    status.className = "muted ai-status-error";
    status.textContent = err.message || "حدث خطأ غير متوقع أثناء إنشاء الامتحان.";
  } finally { btn.disabled = false; }
}
