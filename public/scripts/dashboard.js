/*import { auth, db } from "./firebase-config.js";
import {
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  collection,
  addDoc,
  serverTimestamp,
  query,
  where,
  orderBy,
  onSnapshot,
  updateDoc,
  doc
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

// Wait until user is logged in
onAuthStateChanged(auth, (user) => {
  if (!user) {
    window.location.href = "/index.html";
  } else {
    console.log("User logged in:", user.uid);
    initTaskFeatures(user.uid);
  }
});

function initTaskFeatures(userId) {
  const taskModal = document.getElementById("taskModal");
  const taskForm = document.getElementById("taskForm");
  const taskTitle = document.getElementById("taskTitle");
  const taskDescription = document.getElementById("taskDescription");
  const taskDueDate = document.getElementById("taskDueDate");
  const taskDueTime = document.getElementById("taskDueTime");
  const taskPriority = document.getElementById("taskPriority");
  const cancelTaskBtn = document.getElementById("cancelTaskBtn");
  const closeModalBtn = document.getElementById("closeModal");

  const inboxList = document.getElementById("inboxList");
  const completedList = document.getElementById("completedList");

  // Buttons for opening modal
  const addTaskBtnSidebar = document.getElementById("addTaskBtn");
  const addTaskBtnTopbar = document.querySelector(".add-task-btn");

  // Open/close modal functions
  function openModal() {
    taskModal.classList.remove("hidden");
  }
  function closeModal() {
    taskModal.classList.add("hidden");
    taskForm.reset();
    taskPriority.value = "low";
  }

  // Modal open events
  if (addTaskBtnSidebar) addTaskBtnSidebar.addEventListener("click", openModal);
  if (addTaskBtnTopbar) addTaskBtnTopbar.addEventListener("click", openModal);

  // Modal close events
  cancelTaskBtn.addEventListener("click", closeModal);
  if (closeModalBtn) closeModalBtn.addEventListener("click", closeModal);

  // Handle new task submission
  taskForm.addEventListener("submit", async (e) => {
    e.preventDefault();

    const title = taskTitle.value.trim();
    const description = taskDescription.value.trim();
    const dueDate = taskDueDate.value || null;
    const dueTime = taskDueTime.value || null;
    const priority = taskPriority.value;

    if (!title) return alert("Task title is required");

    try {
      await addDoc(collection(db, "users", userId, "tasks"), {
        title,
        description,
        dueDate,
        dueTime,
        priority,
        status: "pending",
        createdAt: serverTimestamp(),
      });
      closeModal();
    } catch (error) {
      console.error("Error adding task:", error);
    }
  });

  // Load all tasks in real-time
  loadTasks(userId, inboxList, "pending");
  loadTasks(userId, completedList, "completed");
}

// Reusable load tasks function
function loadTasks(userId, targetListElement, statusType) {
  const q = query(
    collection(db, "users", userId, "tasks"),
    where("status", "==", statusType),
    orderBy("createdAt", "desc")
  );

  onSnapshot(q, (snapshot) => {
    targetListElement.innerHTML = "";
    snapshot.forEach((docSnap) => {
      const task = docSnap.data();
      const div = createTaskItem(docSnap.id, task, userId, statusType === "completed");
      targetListElement.appendChild(div);
    });
  });
}

// Create task item HTML
function createTaskItem(taskId, task, userId, isCompleted = false) {
  const div = document.createElement("div");
  div.classList.add("taskItem");
  div.innerHTML = `
    <strong>${task.title}</strong>
    <p>${task.description || "No description"}</p>
    <small>
      Due: ${task.dueDate || "No date"} ${task.dueTime || ""}
      | Priority: ${task.priority}
    </small>
    <span style="float:right;">${task.createdAt?.toDate().toLocaleTimeString() || "Just now"}</span>
    ${!isCompleted ? `<button class="mark-complete">✔ Done</button>` : ""}
  `;

  // Mark complete action
  if (!isCompleted) {
    div.querySelector(".mark-complete").addEventListener("click", async () => {
      await updateDoc(doc(db, "users", userId, "tasks", taskId), {
        status: "completed"
      });
    });
  }

  return div;
}
*/


/*

import { auth, db } from "./firebase-config.js";
import {
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  collection,
  addDoc,
  serverTimestamp,
  query,
  where,
  orderBy,
  onSnapshot,
  updateDoc,
  doc
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

// Wait until user is logged in
onAuthStateChanged(auth, (user) => {
  if (!user) {
    window.location.href = "/index.html";
  } else {
    console.log("User logged in:", user.uid);
    initTaskFeatures(user.uid);
  }
});

function initTaskFeatures(userId) {
  const taskModal = document.getElementById("taskModal");
  const taskForm = document.getElementById("taskForm");
  const taskTitle = document.getElementById("taskTitle");
  const taskDescription = document.getElementById("taskDescription");
  const taskDueDate = document.getElementById("taskDueDate");
  const taskDueTime = document.getElementById("taskDueTime");
  const taskPriority = document.getElementById("taskPriority");
  const cancelTaskBtn = document.getElementById("cancelTaskBtn");
  const closeModalBtn = document.getElementById("closeModal");

  const inboxList = document.getElementById("inboxList");
  const completedList = document.getElementById("completedList");
  const upcomingList = document.getElementById("upcomingList");

  // Buttons for opening modal
  const addTaskBtnSidebar = document.getElementById("addTaskBtn");
  const addTaskBtnTopbar = document.querySelector(".add-task-btn");

  // Open/close modal functions
  function openModal() {
    taskModal.classList.remove("hidden");
  }
  function closeModal() {
    taskModal.classList.add("hidden");
    taskForm.reset();
    taskPriority.value = "low";
  }

  // Modal open events
  if (addTaskBtnSidebar) addTaskBtnSidebar.addEventListener("click", openModal);
  if (addTaskBtnTopbar) addTaskBtnTopbar.addEventListener("click", openModal);

  // Modal close events
  cancelTaskBtn.addEventListener("click", closeModal);
  if (closeModalBtn) closeModalBtn.addEventListener("click", closeModal);

  // Handle new task submission
  taskForm.addEventListener("submit", async (e) => {
    e.preventDefault();

    const title = taskTitle.value.trim();
    const description = taskDescription.value.trim();
    const dueDate = taskDueDate.value || null;
    const dueTime = taskDueTime.value || null;
    const priority = taskPriority.value;

    if (!title) return alert("Task title is required");

    try {
      await addDoc(collection(db, "users", userId, "tasks"), {
        title,
        description,
        dueDate,
        dueTime,
        priority,
        status: "pending",
        createdAt: serverTimestamp(),
      });
      closeModal();
    } catch (error) {
      console.error("Error adding task:", error);
    }
  });

  // Load all tasks in real-time
  loadTasks(userId, inboxList, "pending");
  loadTasks(userId, completedList, "completed");
  loadUpcomingTasks(userId, upcomingList);
}



// Reusable load tasks function
function loadTasks(userId, targetListElement, statusType) {
  const q = query(
    collection(db, "users", userId, "tasks"),
    where("status", "==", statusType),
    orderBy("createdAt", "desc")
  );

  onSnapshot(q, (snapshot) => {
    targetListElement.innerHTML = "";
    snapshot.forEach((docSnap) => {
      const task = docSnap.data();
      const div = createTaskItem(docSnap.id, task, userId, statusType === "completed");
      targetListElement.appendChild(div);
    });
  });
}

// Load upcoming tasks (future due date & still pending)
function loadUpcomingTasks(userId, targetListElement) {
  const q = query(
    collection(db, "users", userId, "tasks"),
    where("status", "==", "pending"),
    orderBy("dueDate", "asc")
  );

  onSnapshot(q, (snapshot) => {
    const now = new Date();
    targetListElement.innerHTML = "";
    snapshot.forEach((docSnap) => {
      const task = docSnap.data();
      if (task.dueDate && new Date(task.dueDate) > now) {
        const div = createTaskItem(docSnap.id, task, userId);
        targetListElement.appendChild(div);
      }
    });
  });
}

// Create task item HTML
function createTaskItem(taskId, task, userId, isCompleted = false) {
  const div = document.createElement("div");
  div.classList.add("taskItem");
  div.innerHTML = `
    <strong>${task.title}</strong>
    <p>${task.description || "No description"}</p>
    <small>
      Due: ${task.dueDate || "No date"} ${task.dueTime || ""}
      | Priority: ${task.priority}
    </small>
    <span style="float:right;">${task.createdAt?.toDate().toLocaleTimeString() || "Just now"}</span>
    ${!isCompleted ? `<button class="mark-complete">✔ Done</button>` : ""}
  `;

  // Mark complete action
  if (!isCompleted) {
    div.querySelector(".mark-complete").addEventListener("click", async () => {
      await updateDoc(doc(db, "users", userId, "tasks", taskId), {
        status: "completed"
      });
    });
  }

  return div;
}
  */


/*
// public/scripts/dashboard.js
import { auth, db } from "./firebase-config.js";
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  collection,
  addDoc,
  serverTimestamp,
  query,
  orderBy,
  onSnapshot,
  updateDoc,
  doc,
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

// -----------------------------
// Auth gate
// -----------------------------
onAuthStateChanged(auth, (user) => {
  if (!user) {
    window.location.href = "/index.html";
  } else {
    console.log("User logged in:", user.uid);
    initTaskFeatures(user.uid);
  }
});

function initTaskFeatures(userId) {
  // Modal elements
  const taskModal = document.getElementById("taskModal");
  const taskForm = document.getElementById("taskForm");
  const taskTitle = document.getElementById("taskTitle");
  const taskDescription = document.getElementById("taskDescription");
  const taskDueDate = document.getElementById("taskDueDate");
  const taskDueTime = document.getElementById("taskDueTime");
  const taskPriority = document.getElementById("taskPriority");
  const cancelTaskBtn = document.getElementById("cancelTaskBtn");
  const closeModalBtn = document.getElementById("closeModal");

  // Lists (must exist in HTML)
  const inboxList = document.getElementById("inboxList");
  const completedList = document.getElementById("completedList");
  const upcomingList = document.getElementById("upcomingList");

  // Buttons to open modal
  const addTaskBtnSidebar = document.getElementById("addTaskBtn");    // sidebar
  const addTaskBtnTopbar = document.querySelector(".add-task-btn");   // top bar

  // ---- Modal helpers
  function openModal() {
    if (!taskModal) return;
    taskModal.classList.remove("hidden");
  }
  function closeModal() {
    if (!taskModal || !taskForm || !taskPriority) return;
    taskModal.classList.add("hidden");
    taskForm.reset();
    taskPriority.value = "low";
  }

  // Open modal
  if (addTaskBtnSidebar) addTaskBtnSidebar.addEventListener("click", openModal);
  if (addTaskBtnTopbar) addTaskBtnTopbar.addEventListener("click", openModal);

  // Close modal
  if (cancelTaskBtn) cancelTaskBtn.addEventListener("click", closeModal);
  if (closeModalBtn) closeModalBtn.addEventListener("click", closeModal);
  if (taskModal) {
    // click on backdrop closes
    taskModal.addEventListener("click", (e) => {
      if (e.target === taskModal) closeModal();
    });
  }

   function checkFormValidity() {
    const title = taskTitle.value.trim();
    const description = taskDescription.value.trim();
    const dueDate = taskDueDate.value;
    const dueTime = taskDueTime.value;
    const wordCount = description.split(/\s+/).filter(Boolean).length;
    const addTaskButton = taskForm.querySelector("button[type='submit']");

    if (title && dueDate && dueTime && wordCount >= 20) {
      addTaskButton.disabled = false;
      addTaskButton.classList.remove("btn-disabled");
    } else {
      addTaskButton.disabled = true;
      addTaskButton.classList.add("btn-disabled");
    }
  }

  [taskTitle, taskDescription, taskDueDate, taskDueTime].forEach((el) => {
    el.addEventListener("input", checkFormValidity);
  });


  // ---- Add new task
  if (taskForm) {
    taskForm.addEventListener("submit", async (e) => {
      e.preventDefault();

      const title = (taskTitle?.value || "").trim();
      const description = (taskDescription?.value || "").trim();
      const dueDate = taskDueDate?.value || null; // "YYYY-MM-DD" or null
      const dueTime = taskDueTime?.value || null; // "HH:MM" or null
      const priority = taskPriority?.value || "low";
       const wordCount = description.split(/\s+/).filter(Boolean).length;


      // Live field validation for enabling Add Task button
  function checkFormValidity() {
    const title = taskTitle.value.trim();
    const description = taskDescription.value.trim();
    const dueDate = taskDueDate.value;
    const dueTime = taskDueTime.value;
    const wordCount = description.split(/\s+/).filter(Boolean).length;
  
  const addTaskButton = taskForm.querySelector("button[type='submit']");

  if (title && dueDate && dueTime && wordCount >= 20) {
    addTaskButton.disabled = false;
    addTaskButton.classList.remove("btn-disabled");
  } else {
    addTaskButton.disabled = true;
    addTaskButton.classList.add("btn-disabled");
  }
}

// Attach live event listeners
[taskTitle, taskDescription, taskDueDate, taskDueTime].forEach(el => {
  el.addEventListener("input", checkFormValidity);
});



      

      try {
        await addDoc(collection(db, "users", userId, "tasks"), {
          title,
          description,
          dueDate,
          dueTime,
          priority,
          status: "pending", // default
          createdAt: serverTimestamp(),
        });
        closeModal();
      } catch (err) {
        console.error("Error adding task:", err);
        alert("Failed to add task.");
      }
    });
  }

  function renderTaskList(tasks) {
  const taskContainer = document.getElementById('taskList'); // Make sure dashboard.html has this div
  taskContainer.innerHTML = ''; // Clear old tasks

  tasks.forEach(task => {
    const taskElement = document.createElement('div');
    taskElement.className =
      "flex justify-between items-start px-4 py-3 border-b border-gray-100 hover:bg-blue-50 cursor-pointer";

    taskElement.innerHTML = `
      <div>
        <div class="font-semibold text-gray-900">${task.title}</div>
        <div class="text-sm text-gray-500">${task.description || ''}</div>
      </div>
      <div class="text-xs text-gray-400">${task.date || ''}</div>
    `;

    taskContainer.appendChild(taskElement);
  });
}


  
  // ---- ONE realtime listener for all tasks (no composite index needed)
  const qAll = query(
  collection(db, "users", userId, "tasks"),
  orderBy("createdAt", "desc")
);

onSnapshot(qAll, (snap) => {
  renderInboxAllTasks(snap, "inboxList");
  renderGroupedTasks(
    snap.docs.filter((d) => d.data().status === "completed"),
    completedList,
    userId,
    "completed"
  );
  renderGroupedTasks(
    snap.docs.filter((d) => isUpcoming(d.data(), new Date())),
    upcomingList,
    userId,
    "upcoming"
  );
});

function groupTasksByDate(tasks) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);

  const groups = {
    "Today": [],
    "Yesterday": [],
    "Older": []
  };

  tasks.forEach(task => {
    if (!task.dueDate) return; // skip if no due date

    const taskDate = new Date(task.dueDate);
    taskDate.setHours(0, 0, 0, 0);

    if (taskDate.getTime() === today.getTime()) {
      groups["Today"].push(task);
    } else if (taskDate.getTime() === yesterday.getTime()) {
      groups["Yesterday"].push(task);
    } else {
      groups["Older"].push(task);
    }
  });

  return groups;
}


function renderInboxAllTasks(snapshot, containerId) {
  const container = document.getElementById(containerId);
  container.innerHTML = "";

  if (!snapshot.size) {
    container.innerHTML = `<div class="empty-message">No tasks added</div>`;
    return;
  }

  const tasks = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
  const grouped = groupTasksByDate(tasks);

  // Order groups for display
  const groupOrder = ["Today", "Yesterday", "Older"];

  groupOrder.forEach(groupName => {
    if (grouped[groupName] && grouped[groupName].length) {
      // Section heading
      container.innerHTML += `
        <div class="task-section">
          <div class="task-group-header">${groupName}</div>
        </div>
      `;

      grouped[groupName].forEach(task => {
        // ✅ Just show the saved description
        let description = task.description || "";

        // Priority badge
        const priorityClass = task.priority ? `priority-${task.priority.toLowerCase()}` : "";
        const priorityLabel = task.priority ? `<span class="priority-badge ${priorityClass}">${task.priority}</span>` : "";

        // Task card
        container.innerHTML += `
          <div class="task-card">
            <div class="task-main">
              <div class="task-title">${task.title}</div>
              <div class="task-desc">${description}</div>
            </div>
            <div class="task-side">
              ${priorityLabel}
              <div class="task-time">${task.dueTime || ""}</div>
            </div>
          </div>
        `;
      });
    }
  });
}




// === Firestore listener for all tasks (Inbox) ===
const qInboxAll = query(
  collection(db, "users", userId, "tasks"),
  orderBy("dueDate", "desc") // sorting by due date
);

onSnapshot(qInboxAll, (snap) => {
  renderInboxAllTasks(snap, "inboxList");
});
}



function renderGroupedTasks(dataSource, targetElement, userId, listType) {
  targetElement.innerHTML = ""; // clear old content

  let docs = Array.isArray(dataSource) ? dataSource : dataSource.docs;

  if (!docs.length) {
    targetElement.innerHTML = `<div class="text-gray-500 p-4 text-sm">No tasks</div>`;
    return;
  }

  // Group tasks by date category
  const groups = { Today: [], Yesterday: [], Older: [] };
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);

  docs.forEach(doc => {
    const task = doc.data();
    const createdAt = task.createdAt?.toDate ? task.createdAt.toDate() : new Date(task.createdAt);
    const taskDate = new Date(createdAt);

    const isToday = taskDate.toDateString() === today.toDateString();
    const isYesterday = taskDate.toDateString() === yesterday.toDateString();

    if (isToday) groups.Today.push({ id: doc.id, ...task });
    else if (isYesterday) groups.Yesterday.push({ id: doc.id, ...task });
    else groups.Older.push({ id: doc.id, ...task });
  });

  // Render each group
  Object.entries(groups).forEach(([groupName, tasks]) => {
    if (!tasks.length) return;

    // Group header
    const header = document.createElement("div");
    header.className = "px-4 py-2 bg-gray-100 text-xs font-semibold text-gray-600 uppercase tracking-wide";
    header.textContent = groupName;
    targetElement.appendChild(header);

    // Group tasks
    tasks.forEach(task => {
      const taskCard = document.createElement("div");
      taskCard.className = "flex items-center justify-between bg-white hover:bg-gray-50 border-b border-gray-200 px-4 py-3 transition cursor-pointer";

      const leftSide = document.createElement("div");
      leftSide.className = "flex flex-col";

      const title = document.createElement("span");
      title.className = "font-medium text-gray-800";
      title.textContent = task.title || "Untitled Task";

      const desc = document.createElement("span");
      desc.className = "text-sm text-gray-500";
      desc.textContent = task.description || "";

      leftSide.appendChild(title);
      leftSide.appendChild(desc);

      const rightSide = document.createElement("div");
      rightSide.className = "text-xs text-gray-400";
      rightSide.textContent = task.dueDate || "";

      taskCard.appendChild(leftSide);
      taskCard.appendChild(rightSide);

      targetElement.appendChild(taskCard);
    });
  });

  // Render groups in order
  for (const [label, items] of Object.entries(groups)) {
    if (items.length > 0) {
      const heading = document.createElement("div");
      heading.className = "task-group-heading";
      heading.textContent = label;
      container.appendChild(heading);

      items.forEach(({ id, task }) => {
        container.appendChild(createEmailLikeRow(id, task, userId, type === "completed"));
      });
    }
  }
}

// Create Gmail-like row
function createEmailLikeRow(taskId, task, userId, isCompleted) {
  const row = document.createElement("div");
  row.className = "taskRow";

  const priorityClass =
    task.priority === "high" ? "priority-high" :
    task.priority === "medium" ? "priority-medium" : "priority-low";

  const created = task.createdAt?.toDate ? task.createdAt.toDate() : new Date();
  const timeString = created.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

  row.innerHTML = `
    <div class="task-left">
      <input type="checkbox" ${isCompleted ? "checked" : ""}>
      <span class="task-title">${escapeHtml(task.title || "")}</span>
      ${task.description ? `<span class="task-desc"> – ${escapeHtml(task.description)}</span>` : ""}
      <span class="task-priority ${priorityClass}">${task.priority?.toUpperCase() || "LOW"}</span>
    </div>
    <div class="task-time">${timeString}</div>
  `;

  // Mark complete toggle
  const checkbox = row.querySelector("input[type=checkbox]");
  if (!isCompleted && checkbox) {
    checkbox.addEventListener("change", async () => {
      try {
        await updateDoc(doc(db, "users", userId, "tasks", taskId), {
          status: "completed",
        });
      } catch (err) {
        console.error("Failed to update task:", err);
      }
    });
  }

  return row;
}


// -----------------------------
// Helpers
// -----------------------------

// Return true if task has a due date/time in the future (and not completed)
function isUpcoming(task, now = new Date()) {
  if (task?.status === "completed") return false;

  const due = parseDueDateTime(task?.dueDate, task?.dueTime, task?.dueDate?.seconds);
  if (!due) return false;

  return due.getTime() > now.getTime();
}

// Accepts:
//  - dateStr: "YYYY-MM-DD" (string) OR Firestore Timestamp via seconds
//  - timeStr: "HH:MM" (string) optional
function parseDueDateTime(dateStrOrUndefined, timeStrOrUndefined, secondsIfTimestamp) {
  try {
    // Timestamp path
    if (typeof secondsIfTimestamp === "number") {
      const base = new Date(secondsIfTimestamp * 1000);
      if (typeof timeStrOrUndefined === "string" && timeStrOrUndefined.length >= 4) {
        const [hh, mm] = timeStrOrUndefined.split(":").map((n) => parseInt(n, 10));
        base.setHours(hh || 0, mm || 0, 0, 0);
      }
      return base;
    }

    // String date path
    if (typeof dateStrOrUndefined === "string" && dateStrOrUndefined.length >= 8) {
      const iso = timeStrOrUndefined
        ? `${dateStrOrUndefined}T${timeStrOrUndefined}:00`
        : `${dateStrOrUndefined}T00:00:00`;
      const dt = new Date(iso);
      return isNaN(dt.getTime()) ? null : dt;
    }

    return null;
  } catch {
    return null;
  }
}

// Create a simple “email-like” row (no card)
function createTaskRow(taskId, task, userId, isCompleted = false) {
  const row = document.createElement("div");
  row.className = "taskRow";

  const created =
    task.createdAt?.toDate?.() instanceof Date
      ? task.createdAt.toDate()
      : null;

  const createdText = created
    ? created.toLocaleString()
    : "just now";

  const dueText = buildDueText(task.dueDate, task.dueTime);

  // Priority pill class: pill-low / pill-medium / pill-high
  const pillClass =
    task.priority === "high"
      ? "pill-high"
      : task.priority === "medium"
      ? "pill-medium"
      : "pill-low";

  row.innerHTML = `
    <div class="row-main">
      <span class="task-title">${escapeHtml(task.title || "")}</span>
      ${task.description ? `<span class="task-desc"> – ${escapeHtml(task.description)}</span>` : ""}
      <span class="priority-pill ${pillClass}">${(task.priority || "low").toUpperCase()}</span>
    </div>
    <div class="row-meta">
      <span class="due">${dueText}</span>
      <span class="created">${createdText}</span>
      ${!isCompleted ? `<button class="mark-complete" title="Mark as done">✔ Done</button>` : ""}
    </div>
  `;

  // Mark complete
  if (!isCompleted) {
    const btn = row.querySelector(".mark-complete");
    if (btn) {
      btn.addEventListener("click", async () => {
        try {
          await updateDoc(doc(db, "users", userId, "tasks", taskId), {
            status: "completed",
          });
        } catch (e) {
          console.error("Failed to mark complete:", e);
        }
      });
    }
  }

  return row;
}

function buildDueText(dueDate, dueTime) {
  if (!dueDate && !dueTime) return "No due date";
  // Timestamp path
  if (dueDate?.seconds) {
    const dt = new Date(dueDate.seconds * 1000);
    const dateStr = dt.toLocaleDateString();
    if (typeof dueTime === "string" && dueTime.length >= 4) {
      return `Due: ${dateStr} ${dueTime}`;
    }
    return `Due: ${dateStr}`;
  }
  // String path
  if (typeof dueDate === "string") {
    return `Due: ${dueDate}${dueTime ? " " + dueTime : ""}`;
  }
  return "Due: —";
}

function escapeHtml(s) {
  return String(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

// -----------------------------
// Section toggle logic
// -----------------------------
document.addEventListener("DOMContentLoaded", () => {
  const inboxSection = document.getElementById("inboxSection");
  const completedSection = document.getElementById("completedSection");
  const upcomingSection = document.getElementById("upcomingSection");

  const inboxNav = document.querySelector(".nav-top li:nth-child(2)");     // Inbox
  const completedNav = document.querySelector(".nav-top li:nth-child(5)"); // Completed
  const upcomingNav = document.querySelector(".nav-top li:nth-child(4)");  // Upcoming

  function hideAllSections() {
    if (inboxSection) inboxSection.style.display = "none";
    if (completedSection) completedSection.style.display = "none";
    if (upcomingSection) upcomingSection.style.display = "none";
  }

  if (inboxNav) {
    inboxNav.addEventListener("click", () => {
      hideAllSections();
      if (inboxSection) inboxSection.style.display = "block";
    });
  }

  if (completedNav) {
    completedNav.addEventListener("click", () => {
      hideAllSections();
      if (completedSection) completedSection.style.display = "block";
    });
  }

  if (upcomingNav) {
    upcomingNav.addEventListener("click", () => {
      hideAllSections();
      if (upcomingSection) upcomingSection.style.display = "block";
    });
  }

  // Default: show inbox
  hideAllSections();
  if (inboxSection) inboxSection.style.display = "block";
});
*/


// public/scripts/dashboard.js
// public/scripts/dashboard.js
import { auth, db } from "./firebase-config.js";
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  collection,
  addDoc,
  serverTimestamp,
  query,
  orderBy,
  onSnapshot,
  updateDoc,
  doc,
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

/* ------------------------------------------------------------------ */
/*  Auth → bootstrap once DOM is ready                                 */
/* ------------------------------------------------------------------ */
onAuthStateChanged(auth, (user) => {
  if (!user) {
    window.location.href = "/index.html";
    return;
  }
  const boot = () => bootstrap(user.uid);
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot, { once: true });
  } else {
    boot();
  }
});



/* ------------------------------------------------------------------ */
/*  Main bootstrap                                                     */
/* ------------------------------------------------------------------ */
function bootstrap(userId) {
  setupNavToggles();
  setupInboxBoard(userId);         // sections + per-section add task
  wireQuickTaskComposer(userId);   // modal & popovers (contenteditable)
  setupLegacyLists(userId);        // safe no-op if those containers not present
}

/* ------------------------------------------------------------------ */
/*  Inbox Board (Sections & Tasks)                                     */
/* ------------------------------------------------------------------ */
function setupInboxBoard(userId) {
  const sectionsWrap = document.getElementById("sectionsWrap");
  const addSectionBtn = document.getElementById("addSectionBtn");
  if (!sectionsWrap) return; // Inbox board not on this page → skip

  // Create section
  if (addSectionBtn) {
    addSectionBtn.addEventListener("click", async () => {
      const name = prompt("Section name");
      if (!name) return;
      try {
        await addDoc(collection(db, "users", userId, "sections"), {
          name: name.trim(),
          order: Date.now(),
          createdAt: serverTimestamp(),
        });
      } catch (e) {
        console.error("Failed to create section:", e);
        alert("Failed to create section");
      }
    });
  }

  // Cache tasks; render when sections arrive/refresh
  let allTasks = [];
  onSnapshot(
    query(collection(db, "users", userId, "tasks"), orderBy("createdAt", "asc")),
    (taskSnap) => {
      allTasks = taskSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
      // sections listener below will re-render with latest allTasks
    }
  );

  // Sections listener
  onSnapshot(
    query(collection(db, "users", userId, "sections"), orderBy("order", "asc")),
    (secSnap) => {
      const sections = secSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
      renderSectionsBoard(sectionsWrap, sections, allTasks);
    }
  );
}



function renderSectionsBoard(host, sections, allTasks) {
  host.innerHTML = "";
  sections.forEach((sec) => {
    const col = document.createElement("div");
    col.className = "section-col";
    col.dataset.sectionId = sec.id;

    const secTasks = allTasks.filter(
      (t) => t.sectionId === sec.id && (t.status || "pending") !== "completed"
    );

    col.innerHTML = `
  <div class="section-head">
    <div>
      <span class="section-title">${escapeHtml(sec.name || "Untitled")}</span>
      <span class="section-count">${secTasks.length}</span>
    </div>
    <div class="section-menu-wrap">
      <button class="btn-ghost section-menu" title="Section menu">⋯</button>
      <div class="section-menu-dropdown hidden">
        <button class="dropdown-item edit-sec">✏️ Edit section</button>
        <button class="dropdown-item del-sec">🗑️ Delete section</button>
        <button class="dropdown-item add-task">➕ Add task</button>
        <button class="dropdown-item clear-sec">🧹 Clear tasks</button>
        <button class="dropdown-item archive-sec">📦 Archive</button>
        <button class="dropdown-item move-sec">↔️ Move section</button>
      </div>
    </div>
  </div>
  <div class="section-list"></div>
  <button class="add-task-inline" type="button"><span class="icon">＋</span>Add task</button>
`;


    const list = col.querySelector(".section-list");
    secTasks.forEach((t) => list.appendChild(renderTaskCard(t)));

    // ✅ add-task button
    const addInline = col.querySelector(".add-task-inline");
    addInline.addEventListener("click", () => openQuickTask(sec.id, sec.name));

    // ✅ menu toggle here
    const menuBtn = col.querySelector(".section-menu");
    const dropdown = col.querySelector(".section-menu-dropdown");

    menuBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      dropdown.classList.toggle("hidden");
    });

    document.addEventListener("click", () => {
      dropdown.classList.add("hidden");
    });

    // ✅ dropdown item actions
    dropdown.querySelector(".edit-sec").addEventListener("click", () => {
      alert(`Edit section: ${sec.name}`);
    });

    dropdown.querySelector(".del-sec").addEventListener("click", () => {
      if (confirm(`Delete section "${sec.name}"?`)) {
        deleteSection(sec.id);
      }
    });

    dropdown.querySelector(".add-task").addEventListener("click", () => {
      openQuickTask(sec.id, sec.name);
    });

    dropdown.querySelector(".clear-sec").addEventListener("click", () => {
      clearSectionTasks(sec.id);
    });

    dropdown.querySelector(".archive-sec").addEventListener("click", () => {
      archiveSection(sec.id);
    });

    dropdown.querySelector(".move-sec").addEventListener("click", () => {
      moveSection(sec.id);
    });

    host.appendChild(col);
  });
}

const inboxBoard = document.querySelector("#inbox-board");
const completedBoard = document.querySelector("#completed-board");
const completedBtn = document.querySelector("#completed-btn");

// Sidebar button → show Completed
completedBtn.addEventListener("click", () => {
  inboxBoard.style.display = "none";
  completedBoard.style.display = "block";
});

// If you want a way back to Inbox:
const inboxBtn = document.querySelector("#inbox-btn");
if (inboxBtn) {
  inboxBtn.addEventListener("click", () => {
    completedBoard.style.display = "none";
    inboxBoard.style.display = "block";
  });
}


/* inbox tasks cards  */

function renderTaskCard(task) {
  const card = document.createElement("div");
  card.className = "task-card";
  card.dataset.taskId = task.id;

  const due = task.dueDate
    ? new Date(task.dueDate).toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
      })
    : "";
  const pri = task.priority ? task.priority : "";

  card.innerHTML = `
    <label class="task-checkbox">
      <input type="checkbox" class="task-complete" />
      <span class="checkmark"></span>
    </label>
    <div class="task-content">
      <div class="task-title"><strong>${escapeHtml(task.title || "")}</strong></div>
      ${
        task.description
          ? `<div class="task-desc">${escapeHtml(task.description)}</div>`
          : ""
      }
      <div class="task-meta">
        ${pri ? `<span class="meta-pill priority">${pri}</span>` : ""}
        ${due ? `<span class="meta-pill due">${due}</span>` : ""}
      </div>
    </div>
  `;

  // ✅ checkbox event
  const checkbox = card.querySelector(".task-complete");
  checkbox.addEventListener("change", async (e) => {
    if (e.target.checked) {
      // Update task status in Firestore
      const taskRef = doc(db, "tasks", task.id);
      await updateDoc(taskRef, { status: "completed" });

      // Remove from Inbox view
      card.remove();

      // Optionally, if you have a completed section live, append there
      const completedList = document.querySelector(".completed-list");
      if (completedList) {
        completedList.appendChild(renderTaskCard({ ...task, status: "completed" }));
      }
    }
  });
   
  return card;
}



checkbox.addEventListener("change", async () => {
  if (checkbox.checked) {
    const taskRef = doc(db, "tasks", task.id);
    await updateDoc(taskRef, { status: "completed" });

    card.remove(); // remove from inbox visually
    handleTaskCompletion(task); // add to completed list
  }
});




function markTaskCompleted(task) {
  // ✅ Update in Firestore
  const db = firebase.firestore();
  db.collection("tasks").doc(task.id).update({
    status: "completed",
    completedAt: new Date()
  });

  // ✅ Add to Completed UI (if completed section exists)
  const completedList = document.getElementById("completed-list");
  if (completedList) {
    const li = document.createElement("li");
    li.innerHTML = `
      <span>✅ ${escapeHtml(task.title)}</span>
      <small class="completed-time">
        ${new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
      </small>
    `;
    completedList.appendChild(li);
  }
}

/* ------------------------------------------------------------------ */
/*  Quick Task Composer (Modal) — contenteditable + popovers           */
/* ------------------------------------------------------------------ */

// composer state shared with column button
const qtState = {
  sectionId: null,
  sectionName: "Inbox",
  dueDate: null,
  dueTime: null,
  priority: "low",
};

function wireQuickTaskComposer(userId) {
  const modal = document.getElementById("quickTaskModal");
  if (!modal) return; // modal not on this page

  const titleEl = document.getElementById("qtTitle");
  const descEl = document.getElementById("qtDesc");
  const sectionNameEl = document.getElementById("qtSectionName");

  const btnDate = document.getElementById("qtDateBtn");
  const btnPriority = document.getElementById("qtPriorityBtn");
  const btnRem = document.getElementById("qtRemindersBtn");
  const btnMore = document.getElementById("qtMoreBtn"); // reserved for future

  const btnCancel = document.getElementById("qtCancel");
  const btnAdd = document.getElementById("qtAdd");

  const popDate = document.getElementById("qtDatePopover");
  const popPrio = document.getElementById("qtPriorityPopover");
  const popRem = document.getElementById("qtRemindersPopover");

  const dateInput = document.getElementById("qtDateInput");
  const timeInput = document.getElementById("qtTimeInput");
  const dateSave = document.getElementById("qtDateSave");
  const dateCancel = document.getElementById("qtDateCancel");

  // public API: open from a section column
  window.openQuickTask = (sectionId, sectionName) => {
    qtState.sectionId = sectionId || null;
    qtState.sectionName = sectionName || "Inbox";
    if (sectionNameEl) sectionNameEl.textContent = qtState.sectionName;
    showModal();
  };

  function showModal() {
    modal.classList.remove("hidden");
    modal.setAttribute("aria-hidden", "false");
    if (titleEl) {
      titleEl.textContent = "";
      titleEl.focus();
    }
    if (descEl) descEl.textContent = "";
    qtState.dueDate = null;
    qtState.dueTime = null;
    qtState.priority = "low";
    closeAllPopovers();
    // restrict calendar to today+
    if (dateInput) dateInput.min = new Date().toISOString().slice(0, 10);
    if (timeInput) timeInput.value = "";
  }

  function hideModal() {
    modal.classList.add("hidden");
    modal.setAttribute("aria-hidden", "true");
    closeAllPopovers();
  }

  function closeAllPopovers() {
    [popDate, popPrio, popRem].forEach((p) => p && p.classList.add("hidden"));
  }

  modal.addEventListener("click", (e) => {
    if (e.target === modal) hideModal();
  });

  // toolbar buttons
  if (btnDate && popDate) {
    btnDate.addEventListener("click", () => {
      closeAllPopovers();
      popDate.classList.toggle("hidden");
      positionPopover(popDate, btnDate);
    });
  }
  if (btnPriority && popPrio) {
    btnPriority.addEventListener("click", () => {
      closeAllPopovers();
      popPrio.classList.toggle("hidden");
      positionPopover(popPrio, btnPriority);
    });
  }
  if (btnRem && popRem) {
    btnRem.addEventListener("click", () => {
      closeAllPopovers();
      popRem.classList.toggle("hidden");
      positionPopover(popRem, btnRem);
    });
  }

  // date popover logic (future only; if today then time must be future)
  if (dateSave && dateCancel && dateInput) {
    dateSave.addEventListener("click", () => {
      if (!dateInput.value) {
        popDate.classList.add("hidden");
        return;
      }
      const dt = new Date(`${dateInput.value}T${(timeInput && timeInput.value) || "00:00"}:00`);
      if (!isFutureDateTime(dt)) {
        alert("Please choose a future date/time.");
        return;
      }
      qtState.dueDate = dateInput.value;
      qtState.dueTime = timeInput && timeInput.value ? timeInput.value : null;
      popDate.classList.add("hidden");
    });
    dateCancel.addEventListener("click", () => popDate.classList.add("hidden"));
  }

  // priority popover
  if (popPrio) {
    popPrio.querySelectorAll(".prio-opt").forEach((btn) => {
      btn.addEventListener("click", () => {
        qtState.priority = btn.dataset.priority || "low";
        popPrio.classList.add("hidden");
      });
    });
  }



  

  // footer
  if (btnCancel) btnCancel.addEventListener("click", hideModal);
  if (btnAdd) {
    btnAdd.addEventListener("click", async () => {
      const title = (titleEl && titleEl.textContent || "").trim();
      const description = (descEl && descEl.textContent || "").trim();
      if (!title) {
        if (titleEl) titleEl.focus();
        return;
      }
      try {
        await db.collection("users").doc(userId).collection("tasks").add({
               title,
           description,
            sectionId: qtState.sectionId || null,
           priority: qtState.priority || "low",
            status: "pending",
           dueDate: qtState.dueDate || null,
            dueTime: qtState.dueTime || null,
            createdAt: new Date(),
       });

        hideModal();
      } catch (e) {
        console.error("Failed to add task:", e);
        alert("Failed to add task");
      }
    });
  }

  // esc to close
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !modal.classList.contains("hidden")) hideModal();
  });
}

/* ------------------------------------------------------------------ */
/*  Optional: legacy grouped lists (Inbox/Completed/Upcoming)          */
/*  Will only run if those targets exist. Keeps compatibility.         */
/* ------------------------------------------------------------------ */
function setupLegacyLists(userId) {
  const inboxList = document.getElementById("inboxList");
  const completedList = document.getElementById("completedList");
  const upcomingList = document.getElementById("upcomingList");
  if (!inboxList && !completedList && !upcomingList) return;

  const qAll = db.collection("users").doc(userId).collection("tasks").orderBy("dueDate", "asc");
qAll.onSnapshot((snap) => {
    if (inboxList) renderInboxAllTasks(snap, inboxList);
    if (completedList) {
      const completedDocs = snap.docs.filter((d) => (d.data().status || "pending") === "completed");
      renderGroupedTasks(completedDocs, completedList);
    }
    if (upcomingList) {
      const now = new Date();
      const upcomingDocs = snap.docs.filter((d) => {
        const data = d.data();
        if ((data.status || "pending") === "completed") return false;
        let due;
        if (typeof data.dueDate === "string") due = new Date(data.dueDate);
        else if (data.dueDate?.seconds) due = new Date(data.dueDate.seconds * 1000);
        else return false;
        return due > now;
        });
      renderGroupedTasks(upcomingDocs, upcomingList);
    }
  });

  function renderInboxAllTasks(snapshot, container) {
    container.innerHTML = "";
    if (!snapshot.size) {
      container.innerHTML = `<div class="empty-message">No tasks added</div>`;
      return;
    }
    const now = new Date();
    now.setHours(0, 0, 0, 0);
    const today = new Date(now);
    const yesterday = new Date(now);
    yesterday.setDate(today.getDate() - 1);

    const upcoming = [];
    const todayTasks = [];
    const yesterdayTasks = [];
    const older = [];

    snapshot.docs.forEach((d) => {
      const t = { id: d.id, ...d.data() };
      let dueDateObj = null;
      if (typeof t.dueDate === "string") {
        dueDateObj = new Date(t.dueDate + (t.dueTime ? "T" + t.dueTime : ""));
      } else if (t.dueDate?.seconds) {
        dueDateObj = new Date(t.dueDate.seconds * 1000);
        if (t.dueTime) {
          const [hh, mm] = t.dueTime.split(":").map(Number);
          dueDateObj.setHours(hh || 0, mm || 0, 0, 0);
        }
      }
      if (dueDateObj && dueDateObj > new Date()) upcoming.push(t);
      else if (dueDateObj && dueDateObj.getTime() === today.getTime()) todayTasks.push(t);
      else if (dueDateObj && dueDateObj.getTime() === yesterday.getTime()) yesterdayTasks.push(t);
      else older.push(t);
    });

    const renderSection = (title, list) => {
      if (!list.length) return;
      const header = document.createElement("div");
      header.className = "task-group-header";
      header.textContent = title;
      container.appendChild(header);
      list.forEach((task) => {
        const row = document.createElement("div");
        row.className = "taskRow";
        row.innerHTML = `
          <input type="checkbox" class="task-checkbox" />
          <div class="task-main">
            <div class="task-title">${escapeHtml(task.title)}</div>
            <div class="task-desc">${escapeHtml(task.description || "")}</div>
          </div>
          <div class="task-date">${formatDateDisplay(task.dueDate, task.dueTime)}</div>
        `;
        container.appendChild(row);
      });
    };


       // Example usage
         document.querySelectorAll(".due-date").forEach(el => {
        const rawDate = el.dataset.date; // store raw date in data-date
        el.textContent = formatDate(rawDate);
   });



    renderSection("Upcoming", upcoming);
    renderSection("Today", todayTasks);
    renderSection("Yesterday", yesterdayTasks);
    renderSection("Older", older);


  }

  function renderGroupedTasks(docs, targetElement) {
    targetElement.innerHTML = "";
    if (!docs.length) {
      targetElement.innerHTML = `<div class="text-gray-500 p-4 text-sm">No tasks</div>`;
      return;
    }
    const groups = { Today: [], Yesterday: [], Older: [] };
    const today = new Date();
    const yesterday = new Date();
    yesterday.setDate(today.getDate() - 1);

    docs.forEach((doc) => {
      const task = doc.data ? doc.data() : doc;
      const created = task.createdAt?.toDate?.() || new Date();
      const dstr = created.toDateString();
      if (dstr === today.toDateString()) groups.Today.push(task);
      else if (dstr === yesterday.toDateString()) groups.Yesterday.push(task);
      else groups.Older.push(task);
    });

    Object.entries(groups).forEach(([label, tasks]) => {
      if (!tasks.length) return;
      const header = document.createElement("div");
      header.className =
        "px-4 py-2 bg-gray-100 text-xs font-semibold text-gray-600 uppercase tracking-wide";
      header.textContent = label;
      targetElement.appendChild(header);

      tasks.forEach((task) => {
        const row = document.createElement("div");
        row.className =
          "flex items-center justify-between bg-white hover:bg-gray-50 border-b border-gray-200 px-4 py-3 transition cursor-pointer";
        row.innerHTML = `
          <div class="flex flex-col">
            <span class="font-medium text-gray-800">${escapeHtml(task.title || "Untitled Task")}</span>
            <span class="text-sm text-gray-500">${escapeHtml(task.description || "")}</span>
          </div>
          <div class="text-xs text-gray-400">${escapeHtml(task.dueTime || "")}</div>
        `;
        targetElement.appendChild(row);
      });
    });
  }
}

/* ------------------------------------------------------------------ */
/*  Nav toggles (Dashboard/Inbox/Upcoming/Completed)                   */
/* ------------------------------------------------------------------ */
function setupNavToggles() {
  const dashboardSection = document.getElementById("dashboardSection");
  const inboxSection = document.getElementById("inboxSection");
  const completedSection = document.getElementById("completedSection");
  const upcomingSection = document.getElementById("upcomingSection");

  const dashboardNav = document.querySelector(".nav-top li:nth-child(1)");
  const inboxNav = document.querySelector(".nav-top li:nth-child(2)");
  const todayNav = document.querySelector(".nav-top li:nth-child(3)"); // placeholder
  const upcomingNav = document.querySelector(".nav-top li:nth-child(4)");
  const completedNav = document.querySelector(".nav-top li:nth-child(5)");

  const sections = [dashboardSection, inboxSection, completedSection, upcomingSection];
  const hideAll = () => sections.forEach((s) => s && (s.style.display = "none"));

  function show(el) {
    hideAll();
    if (el) el.style.display = "block";
  }

  if (dashboardNav) dashboardNav.addEventListener("click", () => show(dashboardSection));
  if (inboxNav) inboxNav.addEventListener("click", () => show(inboxSection));
  if (upcomingNav) upcomingNav.addEventListener("click", () => show(upcomingSection));
  if (completedNav) completedNav.addEventListener("click", () => show(completedSection));

  // default: show Inbox if exists, else do nothing
  if (inboxSection) show(inboxSection);

  // active state highlight
  const navItems = document.querySelectorAll(".nav-top li, .nav-bottom li");
  const setActive = (li) => {
    navItems.forEach((n) => n.classList.remove("active"));
    li.classList.add("active");
  };
  navItems.forEach((li) => li.addEventListener("click", () => setActive(li)));
  if (navItems.length) setActive(navItems[1] || navItems[0]); // try Inbox, fallback first
}

/* ------------------------------------------------------------------ */
/*  Utilities                                                          */
/* ------------------------------------------------------------------ */
function isFutureDateTime(dt) {
  const now = new Date();
  return dt.getTime() > now.getTime();
}

function positionPopover(pop, anchor) {
  if (!pop || !anchor) return;
  const rect = anchor.getBoundingClientRect();
  pop.style.position = "fixed";
  pop.style.top = `${rect.bottom + 8}px`;
  pop.style.left = `${Math.max(8, rect.right - pop.offsetWidth)}px`;
}

function formatDate(dateStr) {
  const date = new Date(dateStr);
  const options = { month: "short", day: "numeric" }; // e.g., Aug 19
  return date.toLocaleDateString("en-US", options);
}

// Example usage
document.querySelectorAll(".due-date").forEach(el => {
  const rawDate = el.dataset.date; // store raw date in data-date
  el.textContent = formatDate(rawDate);
});

function escapeHtml(s) {
  return String(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}


// Sidebar button → toggle between inbox & completed
completedBtn.addEventListener("click", () => {
  inboxBoard.style.display = "none";
  completedBoard.style.display = "block";
});

function handleTaskCompletion(task) {
  const completedList = document.querySelector(".completed-list");

  const completedItem = document.createElement("div");
  completedItem.classList.add("task-card");
  completedItem.innerHTML = `
    <h3>${task.title}</h3>
    <p>${task.description || ""}</p>
    <small>✔ Completed</small>
  `;

  completedList.appendChild(completedItem);
}
