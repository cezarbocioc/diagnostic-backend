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

// Health check endpoint
app.get('/', (req, res) => {
  res.json({ status: 'live', service: 'Visual Diagnostic Concierge API' });
});

app.post('/api/diagnose', upload.single('photo'), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'No image provided' });

    const imageBase64 = req.file.buffer.toString('base64');
    const mimeType = req.file.mimetype || 'image/jpeg';

    const systemPrompt = `You are an expert diagnostic technician for domestic appliances (boilers, heat pumps, white goods) and automotive dashboards.
Analyze the provided image and return a JSON object with this EXACT structure:
{
  "identification": {
    "brand": "string",
    "model_name": "string"
  },
  "fault_analysis": {
    "raw_code_detected": "string (e.g. F.75, EA, P0300, or Visual Low Pressure)",
    "plain_english_summary": "string explaining what is wrong in plain English"
  },
  "triage": {
    "severity": "SAFE_DIY" | "CAUTION_DIY" | "PROFESSIONAL_REQUIRED",
    "diy_allowed": boolean,
    "estimated_repair_time_mins": integer,
    "estimated_repair_cost_range_gbp": { "min": integer, "max": integer },
    "diy_instructions": [
      {
        "step_number": 1,
        "instruction": "string",
        "safety_warning": "optional string or empty"
      }
    ]
  },
  "trade_dispatch": {
    "trade_type_required": "GAS_SAFE_ENGINEER" | "AUTO_ELECTRICIAN" | "MECHANIC" | "PLUMBER",
    "urgency": "LOW" | "MEDIUM" | "HIGH" | "EMERGENCY",
    "likely_replacement_parts": ["string"],
    "copy_paste_quote_request": "string ready for SMS/WhatsApp"
  }
}
Return ONLY pure JSON. Do not include markdown code blocks or commentary.`;

    const promptPayload = {
      contents: [
        {
          role: 'user',
          parts: [
            { text: systemPrompt },
            {
              inlineData: {
                data: imageBase64,
                mimeType: mimeType
              }
            }
          ]
        }
      ],
      config: {
        responseMimeType: "application/json"
      }
    };

    const modelsToTry = ['gemini-2.5-flash', 'gemini-2.5-pro', 'gemini-2.0-flash'];
    let lastError = null;
    let responseText = null;

    for (const modelName of modelsToTry) {
      try {
        console.log(`Diagnosing using ${modelName}...`);
        const response = await ai.models.generateContent({
          model: modelName,
          ...promptPayload
        });
        responseText = response.text;
        console.log(`Diagnosis successful with ${modelName}`);
        break;
      } catch (err) {
        console.warn(`Model ${modelName} error:`, err.message || err);
        lastError = err;
      }
    }

    if (!responseText) {
      throw lastError || new Error('All model fallbacks failed');
    }

    // Clean potential backticks if returned
    const cleanedText = responseText.replace(/```json/g, '').replace(/```/g, '').trim();
    const result = JSON.parse(cleanedText);
    res.json(result);
  } catch (err) {
    console.error('Final Backend Error:', err);
    res.status(500).json({ error: 'Diagnosis failed: ' + (err.message || 'Server error') });
  }
});

const PORT = process.env.PORT || 5000;
app.listen(PORT, '0.0.0.0', () => {
  console.log(`Backend running on port ${PORT}`);
});
