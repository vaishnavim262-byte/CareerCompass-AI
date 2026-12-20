
/* =========================================
   CAREERCOMPASS AI
   COMPLETE FRONTEND JAVASCRIPT
========================================= */

const API_BASE = "http://127.0.0.1:8000";

let currentReport = null;


// =========================================
// DOM ELEMENT HELPER
// =========================================

function getElement(id) {
    return document.getElementById(id);
}


// =========================================
// MESSAGE DISPLAY
// =========================================

function showMessage(elementId, message, isError = false) {

    const element = getElement(elementId);

    if (!element) return;

    element.textContent = message;

    element.classList.toggle("error", isError);
}


// =========================================
// HTML SECURITY
// =========================================

function escapeHTML(value) {

    return String(value ?? "").replace(/[&<>"']/g, char => {

        const entities = {
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#039;"
        };

        return entities[char];
    });
}


// =========================================
// API REQUEST FUNCTION
// =========================================

async function apiRequest(endpoint, options = {}) {

    const headers = {
        ...(options.headers || {})
    };

    const token = sessionStorage.getItem("careerToken");

    if (token && options.auth !== false) {
        headers.Authorization = `Bearer ${token}`;
    }

    if (
        options.body &&
        !(options.body instanceof FormData) &&
        !headers["Content-Type"]
    ) {
        headers["Content-Type"] = "application/json";
    }

    const requestOptions = {
        ...options,
        headers
    };

    delete requestOptions.auth;

    const response = await fetch(
        `${API_BASE}${endpoint}`,
        requestOptions
    );

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {

        throw new Error(
            data.detail || data.message || "Something went wrong."
        );
    }

    return data;
}


// =========================================
// ACCOUNT DISPLAY
// =========================================

function updateAccountDisplay() {

    const token = sessionStorage.getItem("careerToken");

    const username = sessionStorage.getItem("careerUsername");

    const userStatus = getElement("userStatus");

    const logoutBtn = getElement("logoutBtn");

    if (token && username) {

        if (userStatus) {
            userStatus.textContent = `Logged in as ${username}`;
        }

        if (logoutBtn) {
            logoutBtn.classList.remove("hidden");
        }

    } else {

        if (userStatus) {
            userStatus.textContent = "Not logged in";
        }

        if (logoutBtn) {
            logoutBtn.classList.add("hidden");
        }
    }
}


// =========================================
// REGISTER ACCOUNT
// =========================================

const registerForm = getElement("registerForm");

if (registerForm) {

    registerForm.addEventListener("submit", async function (event) {

        event.preventDefault();

        const username = getElement("registerUsername").value.trim();

        const password = getElement("registerPassword").value;

        const button = registerForm.querySelector("button[type='submit']");

        button.disabled = true;

        showMessage("registerMessage", "Creating your account...");

        try {

            const result = await apiRequest(
                "/auth/register",
                {
                    method: "POST",
                    auth: false,
                    body: JSON.stringify({
                        username: username,
                        password: password
                    })
                }
            );

            showMessage(
                "registerMessage",
                result.message || "Registration successful!"
            );

            getElement("loginUsername").value = username;

            registerForm.reset();

        } catch (error) {

            showMessage(
                "registerMessage",
                error.message,
                true
            );

        } finally {

            button.disabled = false;
        }

    });

}


// =========================================
// LOGIN ACCOUNT
// =========================================

const loginForm = getElement("loginForm");

if (loginForm) {

    loginForm.addEventListener("submit", async function (event) {

        event.preventDefault();

        const username = getElement("loginUsername").value.trim();

        const password = getElement("loginPassword").value;

        const button = loginForm.querySelector("button[type='submit']");

        button.disabled = true;

        showMessage("loginMessage", "Logging in...");

        try {

            const result = await apiRequest(
                "/auth/login",
                {
                    method: "POST",
                    auth: false,
                    body: JSON.stringify({
                        username: username,
                        password: password
                    })
                }
            );

            sessionStorage.setItem(
                "careerToken",
                result.access_token
            );

            sessionStorage.setItem(
                "careerUsername",
                result.username
            );

            updateAccountDisplay();

            showMessage(
                "loginMessage",
                result.message || "Login successful!"
            );

            loginForm.reset();

            await loadReports();

        } catch (error) {

            showMessage(
                "loginMessage",
                error.message,
                true
            );

        } finally {

            button.disabled = false;
        }

    });

}


// =========================================
// LOGOUT
// =========================================

const logoutBtn = getElement("logoutBtn");

if (logoutBtn) {

    logoutBtn.addEventListener("click", function () {

        sessionStorage.removeItem("careerToken");

        sessionStorage.removeItem("careerUsername");

        currentReport = null;

        updateAccountDisplay();

        showMessage("loginMessage", "You have logged out.");

        showMessage("reportsMessage", "");

        getElement("reportsList").innerHTML = `
            <p class="muted">
                Log in to view your saved reports.
            </p>
        `;

        getElement("resultsSection").classList.add("hidden");

    });

}


// =========================================
// SKILL DISPLAY
// =========================================

function displaySkills(elementId, skills) {

    const container = getElement(elementId);

    if (!container) return;

    container.innerHTML = "";

    if (!skills || skills.length === 0) {

        container.innerHTML = `
            <p class="muted">No skills found.</p>
        `;

        return;
    }

    skills.forEach(skill => {

        const span = document.createElement("span");

        span.className = "skill-tag";

        span.textContent = skill;

        container.appendChild(span);

    });

}


// =========================================
// CAREER RECOMMENDATIONS
// =========================================

function displayRecommendations(recommendations) {

    const container = getElement("recommendations");

    if (!container) return;

    container.innerHTML = "";

    if (!recommendations || recommendations.length === 0) {

        container.textContent = "No career recommendations available.";

        return;
    }

    recommendations.forEach(item => {

        const card = document.createElement("div");

        card.className = "recommendation-card";

        const title = document.createElement("h3");

        title.textContent = item.career;

        const score = document.createElement("p");

        score.textContent = `${item.match}% match`;

        const reason = document.createElement("p");

        reason.textContent = item.reason;

        card.appendChild(title);
        card.appendChild(score);
        card.appendChild(reason);

        container.appendChild(card);

    });

}


// =========================================
// CAREER ROADMAP GENERATOR
// =========================================

function generateRoadmap(missingSkills, role) {

    const container = getElement("roadmapContent");

    if (!container) return;

    const steps = [];

    // STEP 1: MISSING SKILLS

    if (missingSkills && missingSkills.length > 0) {

        missingSkills.forEach(skill => {

            steps.push({

                title: `Learn ${skill}`,

                description:
                    `Understand the fundamentals of ${skill}, study important concepts and practice with examples.`,

                duration: "Suggested duration: 1-2 weeks"

            });

        });

    } else {

        steps.push({

            title: "Strengthen Your Existing Skills",

            description:
                "You have matched all the required skills. Focus on advanced concepts and practical applications.",

            duration: "Suggested duration: 1-2 weeks"

        });

    }


    // STEP 2: PROJECTS

    steps.push({

        title: "Build Practical Projects",

        description:
            `Create practical projects related to ${role} using your existing and newly learned skills.`,

        duration: "Suggested duration: 2-3 weeks"

    });


    // STEP 3: PRACTICE

    steps.push({

        title: "Practice Technical Concepts",

        description:
            "Solve coding problems, revise technical concepts and practice explaining your solutions.",

        duration: "Suggested duration: 1-2 weeks"

    });


    // STEP 4: PORTFOLIO

    steps.push({

        title: "Build Your Portfolio",

        description:
            "Organize your projects, write clear project descriptions and upload your work to GitHub.",

        duration: "Suggested duration: 1 week"

    });


    // STEP 5: INTERVIEW

    steps.push({

        title: "Prepare for Interviews",

        description:
            `Revise important ${role} concepts, practice interview questions and prepare to explain your projects.`,

        duration: "Suggested duration: 1-2 weeks"

    });


    // DISPLAY ROADMAP

    container.innerHTML = "";

    steps.forEach((step, index) => {

        const card = document.createElement("div");

        card.className = "roadmap-step";

        const heading = document.createElement("h3");

        heading.textContent =
            `Step ${index + 1}: ${step.title}`;

        const description = document.createElement("p");

        description.textContent = step.description;

        const duration = document.createElement("small");

        duration.textContent = step.duration;

        card.appendChild(heading);

        card.appendChild(description);

        card.appendChild(duration);

        container.appendChild(card);

    });

}


// =========================================
// RESUME ANALYSIS FORM
// =========================================

const analyzeForm = getElement("analyzeForm");

if (analyzeForm) {

    analyzeForm.addEventListener("submit", async function (event) {

        event.preventDefault();

        const token = sessionStorage.getItem("careerToken");

        if (!token) {

            showMessage(
                "analyzeMessage",
                "Please log in before analyzing your resume.",
                true
            );

            return;
        }

        const fileInput = getElement("resumeFile");

        const file = fileInput.files[0];

        const role = getElement("careerRole").value;

        const button = getElement("analyzeBtn");


        // VALIDATE FILE

        if (!file) {

            showMessage(
                "analyzeMessage",
                "Please select a PDF resume.",
                true
            );

            return;
        }

        if (
            file.type !== "application/pdf" &&
            !file.name.toLowerCase().endsWith(".pdf")
        ) {

            showMessage(
                "analyzeMessage",
                "Only PDF files are supported.",
                true
            );

            return;
        }

        if (file.size > 10 * 1024 * 1024) {

            showMessage(
                "analyzeMessage",
                "File size must be less than 10 MB.",
                true
            );

            return;
        }


        button.disabled = true;

        button.textContent = "Analyzing...";

        showMessage(
            "analyzeMessage",
            "Please wait. Analyzing your resume..."
        );


        try {

            const formData = new FormData();

            formData.append("file", file);

            const result = await apiRequest(
                `/analyze-resume?role=${encodeURIComponent(role)}`,
                {
                    method: "POST",
                    body: formData
                }
            );


            // STORE REPORT

            currentReport = result;


            // SHOW RESULTS SECTION

            getElement("resultsSection").classList.remove("hidden");


            // SELECTED ROLE

            getElement("resultRole").textContent =
                `Selected Career: ${result.career_role}`;


            // SKILL COVERAGE

            const coverage = Number(result.skill_coverage) || 0;

            getElement("coverageScore").textContent =
                `${coverage.toFixed(2)}%`;

            getElement("coverageBar").style.width =
                `${Math.max(0, Math.min(100, coverage))}%`;

            getElement("coverageBar")
                .parentElement
                .setAttribute("aria-valuenow", coverage);


            // DISPLAY SKILLS

            displaySkills(
                "extractedSkills",
                result.extracted_skills
            );

            displaySkills(
                "matchedSkills",
                result.matched_skills
            );

            displaySkills(
                "missingSkills",
                result.missing_skills
            );


            // CAREER RECOMMENDATIONS

            displayRecommendations(
                result.career_recommendations
            );


            // GENERATE CAREER ROADMAP

            generateRoadmap(
                result.missing_skills,
                result.career_role
            );


            // CLEAR PREVIOUS SAVE MESSAGE

            showMessage("saveMessage", "");


            // SUCCESS MESSAGE

            showMessage(
                "analyzeMessage",
                "Resume analysis completed successfully!"
            );


            // SCROLL TO RESULTS

            getElement("resultsSection").scrollIntoView({
                behavior: "smooth",
                block: "start"
            });


        } catch (error) {

            showMessage(
                "analyzeMessage",
                error.message,
                true
            );

        } finally {

            button.disabled = false;

            button.textContent = "Analyze Resume";

        }

    });

}


// =========================================
// SAVE RESUME REPORT
// =========================================

const saveReportBtn = getElement("saveReportBtn");

if (saveReportBtn) {

    saveReportBtn.addEventListener("click", async function () {

        const token = sessionStorage.getItem("careerToken");

        if (!token) {

            showMessage(
                "saveMessage",
                "Please log in first.",
                true
            );

            return;
        }

        if (!currentReport) {

            showMessage(
                "saveMessage",
                "Please analyze a resume before saving.",
                true
            );

            return;
        }

        saveReportBtn.disabled = true;

        saveReportBtn.textContent = "Saving...";

        try {

            const result = await apiRequest(
                "/reports",
                {
                    method: "POST",
                    body: JSON.stringify({
                        report: currentReport
                    })
                }
            );

            showMessage(
                "saveMessage",
                result.message || "Report saved successfully!"
            );

            await loadReports();

        } catch (error) {

            showMessage(
                "saveMessage",
                error.message,
                true
            );

        } finally {

            saveReportBtn.disabled = false;

            saveReportBtn.textContent = "Save This Report";

        }

    });

}


// =========================================
// LOAD SAVED REPORTS
// =========================================

async function loadReports() {

    const container = getElement("reportsList");

    if (!container) return;

    const token = sessionStorage.getItem("careerToken");

    if (!token) {

        container.innerHTML = `
            <p class="muted">
                Log in to view your saved reports.
            </p>
        `;

        return;
    }

    container.innerHTML = `
        <p class="muted">Loading reports...</p>
    `;

    try {

        const result = await apiRequest("/reports");

        const reports = result.reports || [];

        container.innerHTML = "";

        if (reports.length === 0) {

            container.innerHTML = `
                <p class="muted">
                    No saved reports yet.
                    Analyze and save a resume first.
                </p>
            `;

            showMessage("reportsMessage", "");

            return;
        }


        // DISPLAY EACH REPORT

        reports.forEach(item => {

            const card = document.createElement("div");

            card.className = "report-card";

            const heading = document.createElement("h3");

            heading.textContent = item.career_role;

            const reportId = document.createElement("p");

            reportId.textContent = `Report ID: ${item.id}`;

            const savedDate = document.createElement("p");

            const date = new Date(item.created_at);

            savedDate.textContent =
                `Saved: ${isNaN(date.getTime()) ? item.created_at : date.toLocaleString()}`;

            const coverage = document.createElement("p");

            const score = Number(item.report?.skill_coverage) || 0;

            coverage.textContent =
                `Skill Coverage: ${score.toFixed(2)}%`;

            card.appendChild(heading);

            card.appendChild(reportId);

            card.appendChild(savedDate);

            card.appendChild(coverage);

            container.appendChild(card);

        });


        showMessage(
            "reportsMessage",
            `${reports.length} report(s) found.`
        );

    } catch (error) {

        container.innerHTML = "";

        showMessage(
            "reportsMessage",
            error.message,
            true
        );

    }

}


// =========================================
// REFRESH DASHBOARD
// =========================================

const loadReportsBtn = getElement("loadReportsBtn");

if (loadReportsBtn) {

    loadReportsBtn.addEventListener("click", function () {

        loadReports();

    });

}


// =========================================
// INITIALIZE APPLICATION
// =========================================

document.addEventListener("DOMContentLoaded", function () {

    updateAccountDisplay();

    if (sessionStorage.getItem("careerToken")) {
        loadReports();
    }

});
