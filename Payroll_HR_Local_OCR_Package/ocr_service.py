from fastapi import FastAPI, File, UploadFile
import numpy as np
from PIL import Image
import io
from paddleocr import PaddleOCR
from rapidfuzz import process, utils
import re

app = FastAPI()

# Initialize CPU-optimized, non-generative OCR engine
ocr = PaddleOCR(use_angle_cls=True, lang='en', show_log=False)

def extract_hours_and_date(text_list):
    """Deterministic regex extraction for numbers and dates"""
    hours = None
    date_str = None
    
    for text in text_list:
        # Match hours (e.g., "8", "7.5", "8hrs", "8 hours")
        hrs_match = re.search(r'(\b\d+(\.\d{1,2})?)\s*(hrs|hours|h)?\b', text, re.IGNORECASE)
        if hrs_match and not hours:
            hours = float(hrs_match.group(1))
            
        # Match dates (e.g., 10/24/2026 or 2026-10-24)
        date_match = re.search(r'\b(\d{1,2}[/-]\d{1,2}[/-]\d{2,4})\b', text)
        if date_match and not date_str:
            date_str = date_match.group(1)
            
    return hours, date_str

@app.post("/parse-note/")
async def parse_note(file: UploadFile = File(...), master_jobs: list[str] = []):
    image_bytes = await file.read()
    image = Image.open(io.BytesIO(image_bytes)).convert("RGB")
    
    # 1. Run Pure Character OCR (No LLM generation)
    result = ocr.ocr(np.array(image), cls=True)
    
    extracted_lines = []
    ocr_confidence_scores = []
    
    if result[0]:
        for line in result[0]:
            text = line[1][0]
            confidence = line[1][1]
            extracted_lines.append(text)
            ocr_confidence_scores.append(confidence)

    # Calculate mean OCR visual clarity confidence
    avg_ocr_confidence = (sum(ocr_confidence_scores) / len(ocr_confidence_scores)) * 100 if ocr_confidence_scores else 0

    # 2. Extract hours & dates using strict deterministic rules
    raw_combined_text = " ".join(extracted_lines)
    hours, date_str = extract_hours_and_date(extracted_lines)

    # 3. Fuzzy match extracted text against Supabase Master Jobs list
    matched_job = None
    match_score = 0
    
    if master_jobs and raw_combined_text:
        match_result = process.extractOne(
            raw_combined_text, 
            master_jobs, 
            processor=utils.default_process
        )
        if match_result:
            matched_job, match_score, _ = match_result

    # 4. Composite Confidence Score
    total_confidence = round((avg_ocr_confidence * 0.4) + (match_score * 0.6), 2)

    return {
        "raw_text": raw_combined_text,
        "extracted_hours": hours,
        "extracted_date": date_str,
        "matched_job_name": matched_job,
        "confidence_score": total_confidence,
        "needs_hr_review": total_confidence < 85.0
    }