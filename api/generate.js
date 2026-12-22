export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed" });
  }
  const key = process.env.OPENAI_API_KEY;
  if (!key) return res.status(503).json({ error: "الخادم غير مكتمل الإعداد: أضف OPENAI_API_KEY في إعدادات الاستضافة السرية." });
  const { materialText, startPage = 1, endPage = 10, mcqCount = 15, essayCount = 5, level = "متدرج", notes = "" } = req.body || {};
  if (typeof materialText !== "string" || materialText.trim().length < 80) {
    return res.status(400).json({ error: "النص المستخرج من المادة غير كافٍ لإنشاء اختبار موثوق." });
  }
  if (materialText.length > 120000) return res.status(413).json({ error: "المادة طويلة جدًا لطلب واحد. قسّمها إلى نطاق صفحات أصغر." });
  const prompt = `أنشئ اختبار رياضيات باللغة العربية اعتمادًا حصريًا على المادة العلمية المرفقة. لا تخترع موضوعات أو قوانين غير واردة فيها.
نطاق الصفحات: ${startPage} إلى ${endPage}.
اختيار من متعدد: ${mcqCount}. مقالي: ${essayCount}. المستوى: ${level}.
ملاحظات: ${notes}
أخرج JSON صالحًا فقط بالشكل التالي:
{"title":"...","mcq":[{"question":"...","choices":["أ) ...","ب) ...","ج) ...","د) ..."],"answer":"أ","explanation":"...","difficulty":"سهل"}],"essay":[{"question":"...","modelAnswer":"...","marks":2,"difficulty":"متوسط"}],"coverage":["..."],"warnings":[]}
تحقق من صحة الإجابات والحسابات، واجعل الأسئلة جديدة ومتنوعة.`;
  try {
    const response = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: { "Authorization": `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "gpt-4.1-mini",
        input: [{ role: "system", content: "أنت متخصص في إعداد اختبارات الرياضيات والتحقق من صحة الحلول." },
                { role: "user", content: prompt + "\n\nالمادة العلمية:\n" + materialText }]
      })
    });
    const data = await response.json();
    if (!response.ok) return res.status(response.status).json({ error: data.error?.message || "فشل الاتصال بخدمة التوليد." });
    const output = (data.output || []).flatMap(x => x.content || []).filter(x => x.type === "output_text").map(x => x.text).join("\n");
    if (!output) return res.status(502).json({ error: "لم تصل نتيجة نصية من محرك التوليد." });
    return res.status(200).json({ result: output });
  } catch (e) {
    return res.status(500).json({ error: "تعذر الاتصال بالخدمة. حاول مرة أخرى." });
  }
}