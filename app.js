


const startScreen = document.getElementById("start-screen");
const timerScreen = document.getElementById("timer-screen");
const timerDisplay = document.getElementById("timer");
const sessionType = document.getElementById("session-type");
const sessionMessage = document.getElementById("session-message");

const pauseBtn = document.getElementById("pause-btn");
const resetBtn = document.getElementById("reset-btn");
const breakBtn = document.getElementById("break-btn");
const continueBtn = document.getElementById("continue-btn");

const sessionDots = document.querySelectorAll(".session-dot");
const timerContainer = document.querySelector(".timer-container");

const focusTimeDisplay = document.getElementById("focus-time");
const completedSessionsDisplay = document.getElementById("completed-sessions");

const recoveryScreen =
    document.getElementById("recovery-screen");

const recoverySessionType =
    document.getElementById("recovery-session-type");

const recoveryTime =
    document.getElementById("recovery-time");

const recoveryMessage =
    document.getElementById("recovery-message");

const resumeSessionBtn =
    document.getElementById("resume-session-btn");

const discardSessionBtn =
    document.getElementById("discard-session-btn");

const modes = {
    "quick-start": {
        name: "Quick Start",
        duration: 120,
        message: "Just begin. You only need two minutes."
    },

    "direct-focus": {
        name: "Focus Session",
        duration: 1500,
        message: "One thing at a time."
    },

    "mental-reset": {
        name: "Mental Reset",
        duration: 120,
        message: "Clear your mind before beginning."
    },

    "distraction-reset": {
        name: "Preparation",
        duration: 60,
        message: "Remove distractions and prepare yourself."
    },

    "recovery-break": {
        name: "Recovery Break",
        duration: 300,
        message: "Give yourself some time to recover."
    },

    "short-break": {
        name: "Short Break",
        duration: 300,
        message: "Relax. You have earned this break."
    },

    "long-break": {
        name: "Long Break",
        duration: 900,
        message: "Take some time to recharge."
    }
};

const sessionStorageKey =
    "customizedPomodoroActiveSession";

let savedSession = null;
let isRestoringSession = false;

let currentMode = null;
let currentModeId = null;

let remainingSeconds = 0;
let remainingMilliseconds = 0;
let endTime = 0;
let timerInterval = null;

let isPaused = false;
let isFinished = false;

let completedSessions = 0;

const sessionsPerCycle = 4;
const pauseReminderDelay = 120000;
const resetHoldDuration = 2000;

let overtimeSeconds = 0;

let pauseStartedAt = 0;
let pauseReminderPlayed = false;

let resetHoldTimer = null;

let audioContext = null;


// STEP 7: DASHBOARD AND STORAGE

const storageKey = "customizedPomodoroStats";

let statistics = {};
let ownsWindow = false;
let lockPending = false;
let releaseWindow = null;
let dashboardInterval = null;
const overtimeLimit = 30 * 60 * 1000;
let overtimeDeadline = 0;
let overtimeBlocked = false;
const lockScreen = document.getElementById("lock-screen");
const confirmOvertimeBtn = document.getElementById("confirm-overtime-btn");
const historyPanel = document.getElementById("history-panel");
const resetDialog = document.getElementById("reset-dialog");

let lastFocusTimestamp = null;
let lastSavedAt = Date.now();
let statisticsDirty = false;

const saveInterval = 5000;


function getDateKey(timestamp = Date.now()) {
    const date = new Date(timestamp);

    const year = date.getFullYear();

    const month = String(
        date.getMonth() + 1
    ).padStart(2, "0");

    const day = String(
        date.getDate()
    ).padStart(2, "0");

    return year + "-" + month + "-" + day;
}


function loadStatistics() {
    try {
        const savedData = localStorage.getItem(storageKey);

        if (savedData === null) {
            return {};
        }

        const parsedData = JSON.parse(savedData);

        if (
            parsedData &&
            typeof parsedData === "object" &&
            !Array.isArray(parsedData)
        ) {
            return parsedData;
        }

        return {};

    } catch (error) {
        console.warn("Could not load statistics.", error);
        return {};
    }
}


function saveStatistics(force = false) {
    if (!ownsWindow || !statisticsDirty) {
        return;
    }

    const now = Date.now();

    if (!force && now - lastSavedAt < saveInterval) {
        return;
    }

    try {
        localStorage.setItem(
            storageKey,
            JSON.stringify(statistics)
        );

        lastSavedAt = now;
        statisticsDirty = false;

    } catch (error) {
        lastSavedAt = now;
        console.warn("Could not save statistics.", error);
        document.getElementById("storage-warning").hidden = false;
    }
}


function getDailyStatistics(dateKey = getDateKey()) {
    let dailyData = statistics[dateKey];

    if (
        !dailyData ||
        typeof dailyData !== "object" ||
        Array.isArray(dailyData)
    ) {
        dailyData = {
            focusMilliseconds: 0,
            completedSessions: 0
        };

        statistics[dateKey] = dailyData;
        statisticsDirty = true;
    }

    if (
        !Number.isFinite(dailyData.focusMilliseconds) ||
        dailyData.focusMilliseconds < 0
    ) {
        dailyData.focusMilliseconds = 0;
        statisticsDirty = true;
    }

    if (
        !Number.isInteger(dailyData.completedSessions) ||
        dailyData.completedSessions < 0
    ) {
        dailyData.completedSessions = 0;
        statisticsDirty = true;
    }

    return dailyData;
}


function isFocusMode() {
    return (
        currentModeId === "direct-focus" ||
        currentModeId === "quick-start"
    );
}


function addFocusTime(startTimestamp, endTimestamp) {
    let cursor = startTimestamp;

    while (cursor < endTimestamp) {
        const dateKey = getDateKey(cursor);

        const nextMidnight = new Date(cursor);

        nextMidnight.setHours(24, 0, 0, 0);

        const segmentEnd = Math.min(
            endTimestamp,
            nextMidnight.getTime()
        );

        const dailyData = getDailyStatistics(dateKey);

        dailyData.focusMilliseconds +=
            segmentEnd - cursor;

        statisticsDirty = true;

        cursor = segmentEnd;
    }
}


function trackFocusTime(now = Date.now()) {
    if (
        !ownsWindow ||
        !isFocusMode() ||
        isPaused ||
        lastFocusTimestamp === null
    ) {
        return;
    }

    const trackingEnd =
        currentModeId === "direct-focus"
            ? Math.min(now, overtimeDeadline)
            : Math.min(now, endTime);

    if (trackingEnd <= lastFocusTimestamp) {
        return;
    }

    addFocusTime(
        lastFocusTimestamp,
        trackingEnd
    );

    lastFocusTimestamp = trackingEnd;

}


function recordCompletedSession(timestamp) {
    const dateKey = getDateKey(timestamp);

    const dailyData = getDailyStatistics(dateKey);

    dailyData.completedSessions++;

    statisticsDirty = true;

    updateDashboard();
}


function formatFocus(milliseconds) {
    const seconds = Math.floor(milliseconds / 1000);
    if (seconds < 60) return seconds + "s";
    return Math.floor(seconds / 3600) + "h " + Math.floor(seconds % 3600 / 60) + "m";
}

function readDaily(dateKey) {
    const data = statistics[dateKey] || {};
    return {
        focusMilliseconds: Number.isFinite(data.focusMilliseconds) && data.focusMilliseconds >= 0 ? data.focusMilliseconds : 0,
        completedSessions: Number.isInteger(data.completedSessions) && data.completedSessions >= 0 ? data.completedSessions : 0
    };
}

function setText(element, value) {
    if (element.textContent !== String(value)) element.textContent = value;
}

function updateDashboard() {
    const dailyData = readDaily(getDateKey());
    const focus = formatFocus(dailyData.focusMilliseconds);
    setText(focusTimeDisplay, focus);
    setText(completedSessionsDisplay, dailyData.completedSessions);
    setText(document.getElementById("home-focus-time"), focus);
    setText(document.getElementById("home-completed-sessions"), dailyData.completedSessions);
}

function renderHistory() {
    const days = [];
    for (let offset = 6; offset >= 0; offset--) {
        const date = new Date();
        date.setDate(date.getDate() - offset);
        days.push({date, ...readDaily(getDateKey(date.getTime()))});
    }
    const maximum = Math.max(1, ...days.map(day => day.focusMilliseconds));
    const total = days.reduce((sum, day) => sum + day.focusMilliseconds, 0);
    const sessions = days.reduce((sum, day) => sum + day.completedSessions, 0);
    setText(document.getElementById("weekly-total"), formatFocus(total) + " total · " + sessions + " sessions");
    const rows = days.map(day => {
        const row = document.createElement("div");
        row.className = "history-row";
        const label = document.createElement("span");
        label.textContent = day.date.toLocaleDateString(undefined, {weekday: "short", day: "numeric", month: "short"});
        const track = document.createElement("div");
        track.className = "history-track";
        track.setAttribute("aria-hidden", "true");
        const bar = document.createElement("div");
        bar.className = "history-bar";
        bar.style.width = (100 * day.focusMilliseconds / maximum) + "%";
        track.append(bar);
        const value = document.createElement("span");
        value.className = "history-value";
        value.textContent = formatFocus(day.focusMilliseconds);
        row.append(label, track, value);
        return row;
    });
    document.getElementById("weekly-history").replaceChildren(...rows);
}

function focusHeading(screen) {
    screen.querySelector("h2[tabindex]")?.focus({preventScroll: true});
}

function updateOvertimeProtection(now) {
    if (currentModeId !== "direct-focus" || !isFinished) return;
    if (!overtimeBlocked && now >= overtimeDeadline) {
        overtimeBlocked = true;
        lastFocusTimestamp = null;
        confirmOvertimeBtn.hidden = false;
        sessionMessage.textContent = "Still focusing? Extra time is not being recorded until you confirm.";
        saveActiveSession();
    }
}

function confirmOvertime() {
    if (!ownsWindow || !overtimeBlocked || currentModeId !== "direct-focus" || !isFinished) return;
    const now = Date.now();
    overtimeBlocked = false;
    overtimeDeadline = now + overtimeLimit;
    lastFocusTimestamp = now;
    confirmOvertimeBtn.hidden = true;
    sessionMessage.textContent = "Focus tracking resumed. Take a break whenever you need.";
    saveActiveSession();
}

// AUDIO FUNCTIONS

function initializeAudio() {
    try {
        const AudioContextClass =
            window.AudioContext || window.webkitAudioContext;

        if (!AudioContextClass) {
            return;
        }

        if (audioContext === null) {
            audioContext = new AudioContextClass();
        }

        if (audioContext.state === "suspended") {
            audioContext.resume().catch(function() {});
        }

    } catch (error) {
        console.warn("Audio is unavailable.", error);
    }
}


function playBeep(frequency, duration, delay = 0) {
    if (!audioContext || audioContext.state !== "running") {
        return;
    }

    const oscillator = audioContext.createOscillator();
    const gainNode = audioContext.createGain();

    oscillator.type = "sine";
    oscillator.frequency.value = frequency;

    oscillator.connect(gainNode);
    gainNode.connect(audioContext.destination);

    const start = audioContext.currentTime + delay;
    const end = start + duration;

    gainNode.gain.setValueAtTime(0.001, start);

    gainNode.gain.exponentialRampToValueAtTime(
        0.12,
        start + 0.02
    );

    gainNode.gain.exponentialRampToValueAtTime(
        0.001,
        end
    );

    oscillator.start(start);
    oscillator.stop(end);

    oscillator.onended = function() {
        oscillator.disconnect();
        gainNode.disconnect();
    };
}


function playCompletionAlarm() {
    playBeep(660, 0.2, 0);
    playBeep(660, 0.2, 0.35);
    playBeep(880, 0.35, 0.7);
}


function playPauseReminder() {
    playBeep(440, 0.25);
}


// TIMER FUNCTIONS

function formatTime(seconds) {
    const minutes = Math.floor(seconds / 60);
    const secs = seconds % 60;

    return String(minutes).padStart(2, "0")
        + ":" +
        String(secs).padStart(2, "0");
}


function updateDisplay() {
    if (isFinished) {
        setText(timerDisplay, "+" + formatTime(overtimeSeconds));

        return;
    }

    remainingSeconds = Math.ceil(
        remainingMilliseconds / 1000
    );

    setText(timerDisplay, formatTime(remainingSeconds));
}


function updateProgress() {
    document.getElementById("session-progress").setAttribute("aria-label", completedSessions + " of 4 focus sessions completed");
    sessionDots.forEach(function(dot, index) {
        if (index < completedSessions) {
            dot.classList.add("completed");
            dot.textContent = "●";
        } else {
            dot.classList.remove("completed");
            dot.textContent = "○";
        }
    });
}


function startSession(modeId) {
    if (!ownsWindow) return;
    trackFocusTime();

    clearInterval(timerInterval);
    cancelResetHold();

    currentModeId = modeId;
    currentMode = modes[modeId];

    remainingMilliseconds =
        currentMode.duration * 1000;

    isPaused = false;
    isFinished = false;

    overtimeSeconds = 0;
    pauseStartedAt = 0;
    pauseReminderPlayed = false;

    timerContainer.classList.remove("overtime");
    timerContainer.classList.remove("paused");

    pauseBtn.textContent = "Pause";
    pauseBtn.disabled = false;
    pauseBtn.hidden = false;

    breakBtn.hidden = true;
    continueBtn.hidden = true;

    if (
        modeId !== "direct-focus" &&
        modeId !== "quick-start"
    ) {
        continueBtn.hidden = false;
        continueBtn.textContent = "Skip to focus";
    }

    sessionType.textContent = currentMode.name;
    sessionMessage.textContent = currentMode.message;

    if (modeId === "direct-focus") {
        sessionType.textContent =
            "Focus Session " +
            (completedSessions + 1) +
            "/4";
    }

    startScreen.hidden = true;
    timerScreen.hidden = false;

    const now = Date.now();

    endTime = now + remainingMilliseconds;
    overtimeDeadline = endTime + overtimeLimit;
    overtimeBlocked = false;
    confirmOvertimeBtn.hidden = true;

    if (isFocusMode()) {
        lastFocusTimestamp = now;
    } else {
        lastFocusTimestamp = null;
    }

    updateDisplay();
    updateProgress();
    updateDashboard();

    timerInterval = setInterval(updateTimer, 100);
    saveActiveSession();
    focusHeading(timerScreen);
}


function updateTimer() {
    if (!ownsWindow || currentMode === null) {
        return;
    }

    if (isPaused) {
        checkPauseReminder();
        return;
    }

    if (isFinished) {
        updateOvertime();
        return;
    }

    const now = Date.now();

    trackFocusTime(now);

    remainingMilliseconds = Math.max(
        0,
        endTime - now
    );

    updateDisplay();

    if (remainingMilliseconds === 0) {
        finishSession();
        saveActiveSession();
    }
}


function updateOvertime() {
    const now = Date.now();

    overtimeSeconds = Math.max(
        0,
        Math.floor((now - endTime) / 1000)
    );

    trackFocusTime(now);
    updateOvertimeProtection(now);
    updateDisplay();
}


function checkPauseReminder() {
    const pausedDuration =
        Date.now() - pauseStartedAt;

    if (
        pausedDuration >= pauseReminderDelay &&
        !pauseReminderPlayed
    ) {
        pauseReminderPlayed = true;

        sessionMessage.textContent =
            "Still taking a pause? Resume whenever you are ready.";

        playPauseReminder();
    }
}


function togglePause() {
    if (isFinished || currentMode === null) {
        return;
    }

    initializeAudio();

    if (!isPaused) {
        const previousModeId = currentModeId;

        updateTimer();

        if (
            isFinished ||
            currentModeId !== previousModeId
        ) {
            return;
        }

        isPaused = true;

        lastFocusTimestamp = null;
        pauseStartedAt = Date.now();
        pauseReminderPlayed = false;

        pauseBtn.textContent = "Resume";
        sessionMessage.textContent = "Session paused.";

        timerContainer.classList.add("paused");

    } else {
        const now = Date.now();

        endTime = now + remainingMilliseconds;
        overtimeDeadline = endTime + overtimeLimit;

        isPaused = false;

        if (isFocusMode()) {
            lastFocusTimestamp = now;
        }

        pauseStartedAt = 0;
        pauseReminderPlayed = false;

        pauseBtn.textContent = "Pause";
        sessionMessage.textContent =
            currentMode.message;

        timerContainer.classList.remove("paused");

        updateDisplay();
    }
    saveActiveSession();
}


function finishSession() {
    if (isFinished) {
        return;
    }

    trackFocusTime(endTime);

    if (currentModeId !== "direct-focus") {
        lastFocusTimestamp = null;
    }

    remainingMilliseconds = 0;

    if (currentModeId === "quick-start") {
        startSession("direct-focus");
        return;
    }

    isFinished = true;
    isPaused = false;

    pauseBtn.hidden = true;

    timerContainer.classList.remove("paused");
    timerContainer.classList.add("overtime");

    playCompletionAlarm();

    if (currentModeId === "direct-focus") {
        completedSessions++;

        recordCompletedSession(endTime);

        updateProgress();

        sessionMessage.textContent =
            "Focus session complete. Continue focusing or take a break.";

        breakBtn.hidden = false;
        updateOvertime();

        return;
    }

    updateOvertime();

    if (
        currentModeId === "short-break" ||
        currentModeId === "long-break"
    ) {
        sessionMessage.textContent =
            "Break complete. Ready to focus again?";

        continueBtn.hidden = false;
        continueBtn.textContent = "Continue focus";

        return;
    }

    sessionMessage.textContent =
        "Ready to begin your focus session?";

    continueBtn.hidden = false;
    continueBtn.textContent = "Continue focus";
}


function takeBreak() {
    if (
        !isFinished ||
        currentModeId !== "direct-focus"
    ) {
        return;
    }

    initializeAudio();

    if (completedSessions >= sessionsPerCycle) {
        startSession("long-break");
    } else {
        startSession("short-break");
    }
}


function continueFocus() {
    if (
        currentModeId === null ||
        currentModeId === "direct-focus" ||
        currentModeId === "quick-start"
    ) {
        return;
    }

    initializeAudio();

    if (currentModeId === "long-break") {
        completedSessions = 0;
        updateProgress();
    }

    startSession("direct-focus");
}


// RESET FUNCTIONS

function startResetHold() {
    if (
        resetHoldTimer !== null ||
        currentMode === null
    ) {
        return;
    }

    resetBtn.textContent = "Holding...";
    resetBtn.classList.add("holding");

    resetHoldTimer = setTimeout(function() {
        resetHoldTimer = null;
        resetSession();
    }, resetHoldDuration);
}


function cancelResetHold() {
    clearTimeout(resetHoldTimer);

    resetHoldTimer = null;

    resetBtn.classList.remove("holding");
    resetBtn.textContent = "Reset";
}


function resetSession() {
    if (!ownsWindow) return;
    updateTimer();
    trackFocusTime();
    saveStatistics(true);

    clearInterval(timerInterval);
    timerInterval = null;

    cancelResetHold();

    currentMode = null;
    currentModeId = null;

    remainingSeconds = 0;
    remainingMilliseconds = 0;
    endTime = 0;

    isPaused = false;
    isFinished = false;

    overtimeSeconds = 0;

    pauseStartedAt = 0;
    pauseReminderPlayed = false;

    lastFocusTimestamp = null;

    completedSessions = 0;

    timerContainer.classList.remove("overtime");
    timerContainer.classList.remove("paused");

    pauseBtn.textContent = "Pause";
    pauseBtn.disabled = false;
    pauseBtn.hidden = false;

    breakBtn.hidden = true;
    continueBtn.hidden = true;

    updateProgress();
    updateDashboard();

    clearActiveSession();
    confirmOvertimeBtn.hidden = true;
    overtimeBlocked = false;

    recoveryScreen.hidden = true;
    timerScreen.hidden = true;
    startScreen.hidden = false;
    renderHistory();
    focusHeading(startScreen);
}


// EVENT LISTENERS


// STEP 9.1: ACTIVE SESSION RECOVERY

function saveActiveSession() {
    if (
        !ownsWindow ||
        currentMode === null ||
        isRestoringSession
    ) {
        return;
    }

    const now = Date.now();

    let savedRemaining = remainingMilliseconds;
    let savedOvertime = 0;

    if (!isPaused && !isFinished) {
        savedRemaining = Math.max(
            0,
            endTime - now
        );
    }

    if (isFinished) {
        savedRemaining = 0;

        savedOvertime = Math.max(
            0,
            now - endTime
        );
    }

    trackFocusTime(now);
    const sessionData = {
        version: 1,
        modeId: currentModeId,
        remainingMilliseconds: savedRemaining,
        overtimeMilliseconds: savedOvertime,
        isPaused: isPaused,
        isFinished: isFinished,
        completedSessions: completedSessions,
        overtimeBlocked: overtimeBlocked,
        overtimeAllowance: Math.max(0, overtimeDeadline - now),
        savedAt: now
    };

    try {
        saveStatistics(true);

        localStorage.setItem(
            sessionStorageKey,
            JSON.stringify(sessionData)
        );
        lastSnapshotAt = now;

    } catch (error) {
        console.warn(
            "Could not save active session.",
            error
        );
        document.getElementById("storage-warning").hidden = false;
    }
}


function loadActiveSession() {
    try {
        const data = localStorage.getItem(
            sessionStorageKey
        );

        if (data === null) {
            return null;
        }

        const session = JSON.parse(data);

        if (
            !session ||
            session.version !== 1 ||
            !Object.prototype.hasOwnProperty.call(
                modes,
                session.modeId
            ) ||
            !Number.isFinite(
                session.remainingMilliseconds
            ) ||
            session.remainingMilliseconds < 0 ||
            !Number.isFinite(
                session.overtimeMilliseconds
            ) ||
            session.overtimeMilliseconds < 0 ||
            !Number.isInteger(
                session.completedSessions
            ) ||
            session.completedSessions < 0 ||
            session.completedSessions > sessionsPerCycle ||
            typeof session.isPaused !== "boolean" ||
            typeof session.isFinished !== "boolean" ||
            !Number.isFinite(session.savedAt) ||
            (session.isPaused && session.isFinished)
        ) {
            clearActiveSession();
            return null;
        }

        return session;

    } catch (error) {
        console.warn(
            "Could not load active session.",
            error
        );

        clearActiveSession();

        return null;
    }
}


function clearActiveSession() {
    if (!ownsWindow) return;
    savedSession = null;

    try {
        localStorage.removeItem(
            sessionStorageKey
        );

    } catch (error) {
        console.warn(
            "Could not remove active session.",
            error
        );
    }
}


function showRecoveryScreen(session) {
    savedSession = session;

    startScreen.hidden = true;
    timerScreen.hidden = true;
    recoveryScreen.hidden = false;
    focusHeading(recoveryScreen);

    let name = modes[session.modeId].name;

    if (session.modeId === "direct-focus") {
        const sessionNumber = session.isFinished
            ? session.completedSessions
            : session.completedSessions + 1;

        name = "Focus Session " +
            sessionNumber + "/4";
    }

    recoverySessionType.textContent = name;

    if (session.isFinished) {
        recoveryTime.textContent =
            "+" + formatTime(
                Math.floor(
                    session.overtimeMilliseconds / 1000
                )
            );

        recoveryMessage.textContent =
            "Your previous session was in overtime.";

    } else {
        recoveryTime.textContent = formatTime(
            Math.ceil(
                session.remainingMilliseconds / 1000
            )
        );

        recoveryMessage.textContent =
            session.isPaused
                ? "Your previous session was paused."
                : "Your previous session was saved. Would you like to continue?";
    }
}


function restoreActiveSession() {
    if (!ownsWindow || savedSession === null) {
        return;
    }

    const session = savedSession;

    initializeAudio();

    isRestoringSession = true;

    completedSessions = session.completedSessions;

    recoveryScreen.hidden = true;

    startSession(session.modeId);

    remainingMilliseconds =
        session.remainingMilliseconds;

    isPaused = session.isPaused;
    isFinished = session.isFinished;

    const now = Date.now();

    lastFocusTimestamp = null;
    pauseStartedAt = 0;
    pauseReminderPlayed = false;

    if (isFinished) {
        endTime =
            now - session.overtimeMilliseconds;

        overtimeSeconds = Math.floor(
            session.overtimeMilliseconds / 1000
        );

        pauseBtn.hidden = true;

        timerContainer.classList.add("overtime");

        if (currentModeId === "direct-focus") {
            sessionType.textContent =
                "Focus Session " +
                completedSessions +
                "/4";

            sessionMessage.textContent =
                "Focus session complete. Continue focusing or take a break.";

            breakBtn.hidden = false;
            continueBtn.hidden = true;

            const allowance = Number.isFinite(session.overtimeAllowance)
                ? Math.max(0, Math.min(overtimeLimit, session.overtimeAllowance))
                : Math.max(0, overtimeLimit - session.overtimeMilliseconds);
            overtimeDeadline = now + allowance;
            overtimeBlocked = Boolean(session.overtimeBlocked) || allowance === 0;
            lastFocusTimestamp = overtimeBlocked ? null : now;
            confirmOvertimeBtn.hidden = !overtimeBlocked;
            if (overtimeBlocked) sessionMessage.textContent = "Still focusing? Confirm to resume recording extra time.";

        } else {
            sessionMessage.textContent =
                "Session complete. Ready to focus again?";

            continueBtn.hidden = false;
            continueBtn.textContent =
                "Continue focus";
        }

    } else {
        endTime = now + remainingMilliseconds;
        overtimeDeadline = endTime + overtimeLimit;

        if (isPaused) {
            pauseStartedAt = now;

            pauseBtn.textContent = "Resume";

            sessionMessage.textContent =
                "Session paused.";

            timerContainer.classList.add("paused");

        } else {
            if (isFocusMode()) {
                lastFocusTimestamp = now;
            }
        }
    }

    savedSession = null;
    isRestoringSession = false;

    updateDisplay();
    updateProgress();
    updateDashboard();

    saveActiveSession();
}


function discardActiveSession() {
    if (!ownsWindow) return;
    clearActiveSession();

    recoveryScreen.hidden = true;
    timerScreen.hidden = true;
    startScreen.hidden = false;
    renderHistory();
    focusHeading(startScreen);
}


const startingModes = [
    "quick-start",
    "direct-focus",
    "mental-reset",
    "distraction-reset",
    "recovery-break"
];


startingModes.forEach(function(modeId) {
    const button = document.getElementById(modeId);

    button.addEventListener("click", function() {
        initializeAudio();
        startSession(modeId);
    });
});


pauseBtn.addEventListener("click", togglePause);

breakBtn.addEventListener("click", takeBreak);

continueBtn.addEventListener("click", continueFocus);


resetBtn.title = "Hold for 2 seconds to reset";

resetBtn.setAttribute(
    "aria-label",
    "Hold Reset for 2 seconds"
);


resetBtn.addEventListener("pointerdown", function(event) {
    if (!ownsWindow || event.button !== 0 || !event.isPrimary) {
        return;
    }

    resetBtn.setPointerCapture(event.pointerId);
    startResetHold();
});

resetBtn.addEventListener("pointermove", function(event) {
    const bounds = resetBtn.getBoundingClientRect();
    if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) cancelResetHold();
});
resetBtn.addEventListener("lostpointercapture", cancelResetHold);

window.addEventListener("pointerup", cancelResetHold);

window.addEventListener("pointercancel", cancelResetHold);

resetBtn.addEventListener("pointerleave", cancelResetHold);

resetBtn.addEventListener("contextmenu", function(event) {
    event.preventDefault();
});


resetBtn.addEventListener("keydown", function(event) {
    if (event.key === " " || event.key === "Enter") {
        event.preventDefault();

        if (!event.repeat) {
            startResetHold();
        }
    }
});


resetBtn.addEventListener("keyup", function(event) {
    if (event.key === " " || event.key === "Enter") {
        event.preventDefault();
        cancelResetHold();
    }
});


resetBtn.addEventListener("blur", cancelResetHold);

window.addEventListener("blur", cancelResetHold);


// Window ownership: the lock is held for the life of the controlling page.
function showLock(message, retry = true) {
    startScreen.hidden = timerScreen.hidden = recoveryScreen.hidden = true;
    lockScreen.hidden = false;
    document.getElementById("lock-title").textContent = "Focus is unavailable here";
    document.getElementById("lock-message").textContent = message;
    document.getElementById("retry-lock-btn").hidden = !retry;
    focusHeading(lockScreen);
}

async function acquireWindow() {
    if (ownsWindow || lockPending) return;
    if (!navigator.locks) {
        showLock("This browser does not support safe window protection. Open Focus in a supported browser using HTTPS or localhost.", false);
        return;
    }
    lockPending = true;
    try {
        await navigator.locks.request("customized-pomodoro-window", {ifAvailable: true}, async function(lock) {
            lockPending = false;
            if (!lock) {
                showLock("Focus is already open in another window. Close it, then try again.");
                return;
            }
            // Create the release promise before initializing UI.
            const hold = new Promise(resolve => { releaseWindow = resolve; });
            ownsWindow = true;
            try {
                statistics = loadStatistics();
                statisticsDirty = false;
                lockScreen.hidden = true;
                updateDashboard();
                renderHistory();
                savedSession = loadActiveSession();
                if (savedSession) showRecoveryScreen(savedSession);
                else { startScreen.hidden = false; focusHeading(startScreen); }
                dashboardInterval = setInterval(function() {
                    if (!ownsWindow) return;
                    updateDashboard();
                    if (currentMode !== null && Date.now() - lastSnapshotAt >= saveInterval) {
                        updateTimer();
                        saveActiveSession();
                    }
                    if (!startScreen.hidden && historyPanel.open && historyDate !== getDateKey()) {
                        renderHistory();
                        historyDate = getDateKey();
                    }
                }, 1000);
                await hold;
            } finally {
                ownsWindow = false;
                clearInterval(timerInterval);
                clearInterval(dashboardInterval);
                releaseWindow = null;
            }
        });
    } catch (error) {
        console.error("Window protection failed", error);
        showLock("Window protection could not start. Try again.");
    } finally { lockPending = false; }
}

let lastSnapshotAt = 0;
let historyDate = getDateKey();

document.getElementById("retry-lock-btn").addEventListener("click", acquireWindow);
confirmOvertimeBtn.addEventListener("click", confirmOvertime);
resumeSessionBtn.addEventListener("click", restoreActiveSession);
discardSessionBtn.addEventListener("click", discardActiveSession);
historyPanel.addEventListener("toggle", function() { if (ownsWindow && historyPanel.open) renderHistory(); });
document.getElementById("accessible-reset-btn").addEventListener("click", function() {
    if (ownsWindow && currentMode !== null) resetDialog.showModal();
});
resetDialog.addEventListener("close", function() { if (resetDialog.returnValue === "reset" && ownsWindow) resetSession(); resetDialog.returnValue = ""; });

document.addEventListener("visibilitychange", function() {
    if (!ownsWindow) return;
    if (document.hidden) cancelResetHold();
    updateTimer();
    updateDashboard();
    saveActiveSession();
});

window.addEventListener("pagehide", function() {
    if (!ownsWindow) return;
    updateTimer();
    saveActiveSession();
    saveStatistics(true);
    cancelResetHold();
    clearInterval(timerInterval);
    clearInterval(dashboardInterval);
    ownsWindow = false;
    releaseWindow?.();
});
// A restored back/forward-cache page must not reuse stale timer state.
window.addEventListener("pageshow", function(event) { if (event.persisted) location.reload(); });

acquireWindow();

if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("./sw.js").catch(function(error) {
        console.error("Service Worker registration failed.", error);
    });
}
