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

const DIAGNOSTIC_SCHEMA = {
  type: "object",
  properties: {
    identification: {
      type: "object",
      properties: {
        brand: { type: "string" },
        model_name: { type: "string" }
      },
      required: ["brand", "model_name"]
    },
    fault_analysis: {
      type: "object",
      properties: {
        raw_code_detected: { type: "string" },
        plain_english_summary: { type: "string" }
      },
      required: ["raw_code_detected", "plain_english_summary"]
    },
    triage: {
      type: "object",
      properties: {
        severity: { type: "string", enum: ["SAFE_DIY", "CAUTION_DIY", "PROFESSIONAL_REQUIRED"] },
        diy_allowed: { type: "boolean" },
        estimated_repair_time_mins: { type: "integer" },
        estimated_repair_cost_range_gbp: {
          type: "object",
          properties: { min: { type: "integer" }, max: { type: "integer" } },
          required: ["min", "max"]
        },
        diy_instructions: {
          type: "array",
          items: {
            type: "object",
            properties: {
              step_number: { type: "integer" },
              instruction: { type: "string" },
              safety_warning: { type: "string" }
            },
            required: ["step_number", "instruction"]
          }
        }
      },
      required: ["severity", "diy_allowed", "estimated_repair_cost_range_gbp"]
    },
    trade_dispatch: {
      type: "object",
      properties: {
        trade_type_required: { type: "string" },
        urgency: { type: "string" },
        likely_replacement_parts: { type: "array", items: { type: "string" } },
        copy_paste_quote_request: { type: "string" }
      },
      required: ["trade_type_required", "urgency", "copy_paste_quote_request"]
    }
  },
  required: ["identification", "fault_analysis", "triage", "trade_dispatch"]
};

app.post('/api/diagnose', upload.single('photo'), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'No image provided' });

    const imageBase64 = req.file.buffer.toString('base64');
    const mimeType = req.file.mimetype || 'image/jpeg';

    const promptPayload = {
      contents: [
        {
          role: 'user',
          parts: [
            {
              text: "You are an expert diagnostic technician for home boilers and automotive dashboards. Identify the fault and return a structured diagnostic assessment."
            },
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
        responseMimeType: "application/json",
        responseSchema: DIAGNOSTIC_SCHEMA
      }
    };

    // Array of fallback models in case of high demand / 503 errors
    const modelsToTry = ['gemini-2.5-flash', 'gemini-2.5-pro', 'gemini-2.0-flash'];
    let lastError = null;
    let responseText = null;

    for (const modelName of modelsToTry) {
      try {
        console.log(`Attempting diagnosis with ${modelName}...`);
        const response = await ai.models.generateContent({
          model: modelName,
          ...promptPayload
        });
        responseText = response.text;
        console.log(`Success with ${modelName}`);
        break; // Exit loop on successful response
      } catch (err) {
        console.warn(`${modelName} failed, trying next model...`);
        lastError = err;
      }
    }

    if (!responseText) {
      throw lastError || new Error('All model endpoints failed');
    }

    const result = JSON.parse(responseText);
    res.json(result);
  } catch (err) {
    console.error('Final Backend Error:', err);
    res.status(500).json({ error: 'Diagnosis failed due to upstream high demand. Please retry in a few seconds.' });
  }
});

const PORT = process.env.PORT || 5000;
app.listen(PORT, '0.0.0.0', () => {
  console.log(`Backend running on port ${PORT}`);
});
