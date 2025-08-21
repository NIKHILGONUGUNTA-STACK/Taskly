import { initializeApp } from "https://www.gstatic.com/firebasejs/9.23.0/firebase-app.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/9.23.0/firebase-auth.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/9.23.0/firebase-firestore.js";

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);



document.addEventListener("DOMContentLoaded", () => {
  const testimonials = [
    { name: "Alex J.", text: "Taskly saved our team hours every week. From daily standups to deadline tracking, it's all smooth now. The UI is super intuitive." },
    { name: "Rina D.", text: "Perfect for keeping track of everything." },
    { name: "Mohit K.", text: "Clean UI, easy to use, just perfect." },
    { name: "Tara V.", text: "Reminders and attachments helped my productivity." },
    { name: "Imran C.", text: "So intuitive! My whole team adopted it instantly." },
    { name: "Priya N.", text: "Best free productivity tool out there." },
    { name: "Carlos W.", text: "Highly recommend it for small teams!" },
    { name: "Sasha L.", text: "I love the update notifications. Simple but powerful." },
    { name: "Noah P.", text: "Collaboration was never this easy." },
    { name: "Fatima M.", text: "Saved me from so many missed deadlines!" }
  ];

  const track = document.getElementById("testimonialTrack");

  testimonials.forEach(({ name, text }) => {
    const card = document.createElement("div");
    card.className = "testimonial-card";
    card.innerHTML = `
      <p class="quote">❝ ${text} ❞</p>
      <p class="author">– <strong>${name}</strong></p>
    `;
    track.appendChild(card);
  });
  track.innerHTML += track.innerHTML;
});


