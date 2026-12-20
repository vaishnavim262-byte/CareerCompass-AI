
from fastapi import (
    FastAPI, UploadFile, File, Query,
    HTTPException, Header
)
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
from pathlib import Path
from datetime import datetime, timedelta, timezone
import sqlite3
import pymupdf
import re
import os
import json
import hashlib
import secrets
import hmac
import base64


# =====================================
# APP CONFIGURATION
# =====================================

app = FastAPI(
    title="CareerCompass AI",
    version="1.0.0",
    description="AI-powered Resume Analyzer and Career Guidance System"
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://127.0.0.1:5500",
        "http://localhost:5500"
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# =====================================
# DATABASE
# =====================================

BASE_DIR = Path(__file__).resolve().parent
DB_PATH = BASE_DIR / "careercompass.db"

SECRET_KEY = os.getenv("CAREERCOMPASS_SECRET")

if not SECRET_KEY:
    SECRET_KEY = secrets.token_urlsafe(32)
    print("WARNING: Temporary token secret. Set CAREERCOMPASS_SECRET to keep logins valid after restart.")


def get_db():
    connection = sqlite3.connect(DB_PATH)
    connection.row_factory = sqlite3.Row
    return connection


def initialize_database():
    with get_db() as connection:

        connection.execute("""
            CREATE TABLE IF NOT EXISTS users (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                username TEXT NOT NULL COLLATE NOCASE UNIQUE,
                password_hash TEXT NOT NULL,
                salt TEXT NOT NULL,
                created_at TEXT NOT NULL
            )
        """)

        connection.execute("""
            CREATE TABLE IF NOT EXISTS reports (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER NOT NULL,
                career_role TEXT NOT NULL,
                report_json TEXT NOT NULL,
                created_at TEXT NOT NULL,
                FOREIGN KEY(user_id) REFERENCES users(id)
            )
        """)


initialize_database()


# =====================================
# REQUEST MODELS
# =====================================

class AccountRequest(BaseModel):
    username: str = Field(min_length=3, max_length=30)
    password: str = Field(min_length=8, max_length=128)


class SaveReportRequest(BaseModel):
    report: dict


# =====================================
# PASSWORD SECURITY
# =====================================

def hash_password(password, salt):
    return hashlib.pbkdf2_hmac(
        "sha256",
        password.encode("utf-8"),
        salt,
        200000
    ).hex()


# =====================================
# TOKEN FUNCTIONS
# =====================================

def encode_token(user_id):

    payload = {
        "user_id": user_id,
        "expires": int(
            (datetime.now(timezone.utc) + timedelta(hours=12)).timestamp()
        )
    }

    encoded = base64.urlsafe_b64encode(
        json.dumps(payload).encode()
    ).decode().rstrip("=")

    signature = hmac.new(
        SECRET_KEY.encode(),
        encoded.encode(),
        hashlib.sha256
    ).digest()

    signature = base64.urlsafe_b64encode(
        signature
    ).decode().rstrip("=")

    return encoded + "." + signature


def decode_token(token):

    try:
        encoded, signature = token.split(".")

        expected = hmac.new(
            SECRET_KEY.encode(),
            encoded.encode(),
            hashlib.sha256
        ).digest()

        actual = base64.urlsafe_b64decode(
            signature + "=" * (-len(signature) % 4)
        )

        if not hmac.compare_digest(expected, actual):
            raise ValueError()

        payload = json.loads(
            base64.urlsafe_b64decode(
                encoded + "=" * (-len(encoded) % 4)
            )
        )

        if payload["expires"] < int(
            datetime.now(timezone.utc).timestamp()
        ):
            raise ValueError()

        return payload["user_id"]

    except Exception:
        raise HTTPException(
            status_code=401,
            detail="Invalid or expired login. Please log in again."
        )


def get_current_user(authorization):

    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(
            status_code=401,
            detail="Please log in first."
        )

    token = authorization.split(" ", 1)[1].strip()
    user_id = decode_token(token)

    with get_db() as connection:
        user = connection.execute(
            "SELECT id, username FROM users WHERE id = ?",
            (user_id,)
        ).fetchone()

    if not user:
        raise HTTPException(
            status_code=401,
            detail="User account not found."
        )

    return user


# =====================================
# HOME AND HEALTH
# =====================================

@app.get("/")
def home():
    return {
        "message": "Welcome to CareerCompass AI!",
        "status": "Running"
    }


@app.get("/health")
def health():
    return {"status": "OK"}


# =====================================
# REGISTER
# =====================================

@app.post("/auth/register")
def register(data: AccountRequest):

    username = data.username.strip()

    if not re.fullmatch(r"[A-Za-z0-9_.-]{3,30}", username):
        raise HTTPException(
            status_code=400,
            detail="Username can contain letters, numbers, _, . and - only."
        )

    salt = secrets.token_bytes(16)
    password_hash = hash_password(data.password, salt)

    try:
        with get_db() as connection:
            connection.execute(
                """
                INSERT INTO users
                (username, password_hash, salt, created_at)
                VALUES (?, ?, ?, ?)
                """,
                (
                    username,
                    password_hash,
                    salt.hex(),
                    datetime.now(timezone.utc).isoformat()
                )
            )

        return {
            "message": "Registration successful. Please log in."
        }

    except sqlite3.IntegrityError:
        raise HTTPException(
            status_code=409,
            detail="Username already registered."
        )


# =====================================
# LOGIN
# =====================================

@app.post("/auth/login")
def login(data: AccountRequest):

    with get_db() as connection:
        user = connection.execute(
            """
            SELECT id, username, password_hash, salt
            FROM users
            WHERE username = ?
            """,
            (data.username.strip(),)
        ).fetchone()

    if not user:
        raise HTTPException(
            status_code=401,
            detail="Incorrect username or password."
        )

    salt = bytes.fromhex(user["salt"])
    entered_hash = hash_password(data.password, salt)

    if not hmac.compare_digest(
        entered_hash,
        user["password_hash"]
    ):
        raise HTTPException(
            status_code=401,
            detail="Incorrect username or password."
        )

    return {
        "message": "Login successful.",
        "access_token": encode_token(user["id"]),
        "token_type": "bearer",
        "username": user["username"]
    }


# =====================================
# CAREER SKILLS
# =====================================

career_skills = {
    "AI/ML Engineer": [
        "python", "machine learning", "pandas",
        "scikit-learn", "deep learning", "numpy"
    ],

    "Full Stack Developer": [
        "html", "css", "javascript",
        "react", "node.js", "mysql"
    ],

    "Data Scientist": [
        "python", "pandas", "numpy",
        "sql", "machine learning", "statistics"
    ],

    "Python Developer": [
        "python", "sql", "django",
        "flask", "api", "git"
    ]
}


skills_database = [
    "machine learning",
    "deep learning",
    "problem solving",
    "communication",
    "data analysis",
    "scikit-learn",
    "javascript",
    "python",
    "java",
    "c++",
    "c",
    "html",
    "css",
    "pandas",
    "numpy",
    "react",
    "node.js",
    "mysql",
    "sql",
    "statistics",
    "django",
    "flask",
    "fastapi",
    "api",
    "git"
]


# =====================================
# SKILL EXTRACTION
# =====================================

def extract_skills(resume_text):

    text = resume_text.lower()
    extracted = []

    for skill in skills_database:

        pattern = (
            r"(?<![a-z0-9+#])"
            + re.escape(skill)
            + r"(?![a-z0-9+#])"
        )

        if re.search(pattern, text):
            extracted.append(skill)

    return extracted


# =====================================
# CAREER MATCHING
# =====================================

def calculate_career_match(extracted, role, required):

    matched = [
        skill for skill in required
        if skill in extracted
    ]

    missing = [
        skill for skill in required
        if skill not in extracted
    ]

    percentage = round(
        len(matched) / len(required) * 100, 2
    ) if required else 0

    return {
        "career": role,
        "match": percentage,
        "matched_skills": matched,
        "missing_skills": missing,
        "reason": (
            f"{len(matched)} out of "
            f"{len(required)} required skills matched."
        )
    }


# =====================================
# RESUME ANALYZER
# =====================================

@app.post("/analyze-resume")
async def analyze_resume(
    role: str = Query(...),
    file: UploadFile = File(...)
):

    if not file.filename or not file.filename.lower().endswith(".pdf"):
        raise HTTPException(
            status_code=400,
            detail="Please upload a PDF file."
        )

    content = await file.read()

    if not content:
        raise HTTPException(
            status_code=400,
            detail="Uploaded PDF is empty."
        )

    if len(content) > 10 * 1024 * 1024:
        raise HTTPException(
            status_code=413,
            detail="PDF must be smaller than 10 MB."
        )

    try:
        with pymupdf.open(
            stream=content,
            filetype="pdf"
        ) as pdf:

            resume_text = "".join(
                page.get_text()
                for page in pdf
            )

    except Exception:
        raise HTTPException(
            status_code=400,
            detail="Invalid PDF file."
        )

    if not resume_text.strip():
        raise HTTPException(
            status_code=400,
            detail="No readable text found in PDF."
        )

    selected_role = next(
        (
            name for name in career_skills
            if name.lower() == role.strip().lower()
        ),
        None
    )

    if not selected_role:
        raise HTTPException(
            status_code=400,
            detail="Please select a valid career role."
        )

    extracted = extract_skills(resume_text)

    selected_result = calculate_career_match(
        extracted,
        selected_role,
        career_skills[selected_role]
    )

    recommendations = [
        calculate_career_match(extracted, career, required)
        for career, required in career_skills.items()
    ]

    recommendations.sort(
        key=lambda item: item["match"],
        reverse=True
    )

    return {
        "career_role": selected_role,
        "extracted_skills": extracted,
        "matched_skills": selected_result["matched_skills"],
        "missing_skills": selected_result["missing_skills"],
        "skill_coverage": selected_result["match"],
        "career_recommendations": recommendations
    }


# =====================================
# SAVE REPORT
# =====================================

@app.post("/reports")
def save_report(
    data: SaveReportRequest,
    authorization: str = Header(None)
):

    user = get_current_user(authorization)
    report = data.report

    career_role = report.get("career_role")

    if career_role not in career_skills:
        raise HTTPException(
            status_code=400,
            detail="Invalid career role."
        )

    with get_db() as connection:

        cursor = connection.execute(
            """
            INSERT INTO reports
            (user_id, career_role, report_json, created_at)
            VALUES (?, ?, ?, ?)
            """,
            (
                user["id"],
                career_role,
                json.dumps(report),
                datetime.now(timezone.utc).isoformat()
            )
        )

        report_id = cursor.lastrowid

    return {
        "message": "Report saved successfully.",
        "report_id": report_id
    }


# =====================================
# GET SAVED REPORTS
# =====================================

@app.get("/reports")
def get_saved_reports(
    authorization: str = Header(None)
):

    user = get_current_user(authorization)

    with get_db() as connection:

        reports = connection.execute(
            """
            SELECT id, career_role, report_json, created_at
            FROM reports
            WHERE user_id = ?
            ORDER BY id DESC
            """,
            (user["id"],)
        ).fetchall()

    return {
        "reports": [
            {
                "id": report["id"],
                "career_role": report["career_role"],
                "created_at": report["created_at"],
                "report": json.loads(report["report_json"])
            }
            for report in reports
        ]
    }
