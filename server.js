const express = require('express');
const cors = require('cors');
const multer = require('multer');
const { GoogleGenAI } = require('@google/genai');
require('dotenv').config();

const app = express();
app.use(cors());
app.use(express.json());

const upload = multer({ storage: multer.memoryStorage() });
const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

app.get('/', (req, res) => {
  res.json({ status: 'live' });
});

app.post('/api/diagnose', upload.single('photo'), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'No image uploaded' });

    const imageBase64 = req.file.buffer.toString('base64');
    const mimeType = req.file.mimetype || 'image/jpeg';

    const prompt = `You are an expert diagnostic technician for home boilers and automotive dashboards.
Analyze the image and return a JSON object with this EXACT structure:
{
  "identification": { "brand": "string", "model_name": "string" },
  "fault_analysis": { "raw_code_detected": "string", "plain_english_summary": "string" },
  "triage": {
    "severity": "SAFE_DIY",
    "diy_allowed": true,
    "estimated_repair_time_mins": 15,
    "estimated_repair_cost_range_gbp": { "min": 0, "max": 0 },
    "diy_instructions": [
      { "step_number": 1, "instruction": "Step 1 instruction", "safety_warning": "" }
    ]
  },
  "trade_dispatch": {
    "trade_type_required": "GAS_SAFE_ENGINEER",
    "urgency": "LOW",
    "likely_replacement_parts": ["Part name"],
    "copy_paste_quote_request": "Quote text ready for contractor"
  }
}
Severity options: SAFE_DIY, CAUTION_DIY, PROFESSIONAL_REQUIRED.
Return ONLY raw JSON, no markdown backticks.`;

    const response = await ai.models.generateContent({
      model: 'gemini-2.5-flash',
      contents: [
        {
          role: 'user',
          parts: [
            { text: prompt },
            { inlineData: { data: imageBase64, mimeType: mimeType } }
          ]
        }
      ],
      config: { responseMimeType: "application/json" }
    });

    const cleaned = response.text.replace(/```json/g, '').replace(/```/g, '').trim();
    res.json(JSON.parse(cleaned));
  } catch (err) {
    console.error('API Error:', err);
    res.status(500).json({ error: err.message || 'Diagnosis failed' });
  }
});

const PORT = process.env.PORT || 5000;
app.listen(PORT, '0.0.0.0', () => console.log(`Live on port ${PORT}`));
