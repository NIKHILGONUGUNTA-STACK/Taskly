import { useState } from "react";
import { Link } from "react-router-dom";
import {
  HiOutlineBellAlert,
  HiOutlineCalendarDays,
  HiOutlineChartBar,
  HiOutlineCheck,
  HiOutlineClipboardDocumentCheck,
  HiOutlineFolder,
  HiOutlinePencilSquare,
  HiOutlineSun,
} from "react-icons/hi2";
import { TasklyLogo } from "@/components/shared";
import "./landing.css";

const TESTIMONIALS = [
  {
    name: "Alex J.",
    text: "Docket saved our team hours every week. From daily standups to deadline tracking, it's all smooth now. The UI is super intuitive.",
  },
  { name: "Rina D.", text: "Perfect for keeping track of everything." },
  { name: "Mohit K.", text: "Clean UI, easy to use, just perfect." },
  { name: "Tara V.", text: "Reminders and attachments helped my productivity." },
  { name: "Imran C.", text: "So intuitive! My whole team adopted it instantly." },
  { name: "Priya N.", text: "Best free productivity tool out there." },
  { name: "Carlos W.", text: "Highly recommend it for small teams!" },
  { name: "Sasha L.", text: "I love the update notifications. Simple but powerful." },
  { name: "Noah P.", text: "Collaboration was never this easy." },
  { name: "Fatima M.", text: "Saved me from so many missed deadlines!" },
];

export function LandingPage() {
  const [activeMockup, setActiveMockup] = useState<"dashboard" | "inbox">("dashboard");

  return (
    <div className="taskly-legacy-landing">
      <header className="hero-header">
        <div className="navbar">
          <div className="logo">
            <TasklyLogo className="text-[#0f172a] dark:text-[#0f172a]" />
          </div>
          <nav className="nav-links">
            <ul>
              <li>
                <Link to="/app">Dashboard</Link>
              </li>
              <li>
                <a href="#pricing">Pricing</a>
              </li>
              <li>
                <a href="#testimonials">Testimonials</a>
              </li>
              <li>
                <a href="#contact">Contact</a>
              </li>
              <li>
                <Link to="/login" className="login-btn">
                  Login
                </Link>
              </li>
              <li>
                <Link to="/register" className="signup-btn">
                  Sign Up
                </Link>
              </li>
            </ul>
          </nav>
        </div>
      </header>

      <section className="hero">
        <div className="container hero-content">
          <div className="hero-text">
            <h1>Stay Organized with Docket</h1>
            <p>
              Plan your day, track your tasks, and boost your productivity with our intuitive task
              manager.
            </p>
            <div className="cta-buttons">
              <Link to="/register" className="btn-primary">
                Get Started
              </Link>
            </div>
          </div>
          <div className="hero-image">
            <img src="/assets/images/hero-banner.png" alt="Docket Illustration" />
          </div>
        </div>
      </section>

      <section className="features" id="features">
        <div className="container">
          <h2 className="section-title">Powerful features to Boost productivity</h2>
          <div className="features-grid">
            <div className="feature-card">
              <div className="feature-badge">New</div>
              <div className="icon-wrapper">
                <HiOutlineClipboardDocumentCheck size={29} />
              </div>
              <h3>Task Management</h3>
              <p>
                Create, organize, and prioritize tasks with intuitive to-do lists that adapt to your
                workflow.
              </p>
            </div>

            <div className="feature-card">
              <div className="feature-badge">New</div>
              <div className="icon-wrapper">
                <HiOutlineCalendarDays size={29} />
              </div>
              <h3>Daily Scheduling</h3>
              <p>
                Plan your entire day with a visual timeline and automatic reminders for better focus.
              </p>
            </div>

            <div className="feature-card">
              <div className="feature-badge">New</div>
              <div className="icon-wrapper">
                <HiOutlineChartBar size={29} />
              </div>
              <h3>Productivity Insights</h3>
              <p>
                Track your progress and view powerful analytics to stay motivated and consistent.
              </p>
            </div>

            <div className="feature-card">
              <div className="feature-badge">New</div>
              <div className="icon-wrapper">
                <img
                  src="/assets/icons/team-collaboration.svg"
                  alt="Collaboration Icon"
                  width={31}
                  height={31}
                />
              </div>
              <h3>Team Collaboration</h3>
              <p>Assign tasks, share with teammates, and collaborate in real time.</p>
            </div>

            <div className="feature-card">
              <div className="feature-badge">New</div>
              <div className="icon-wrapper">
                <img
                  src="/assets/icons/attachments.svg"
                  alt="Attachments Icon"
                  width={29}
                  height={29}
                />
              </div>
              <h3>File Attachments</h3>
              <p>Attach files and documents to tasks for better clarity and context.</p>
            </div>

            <div className="feature-card">
              <div className="feature-badge">New</div>
              <div className="icon-wrapper">
                <HiOutlineFolder size={29} />
              </div>
              <h3>Projects &amp; Labels</h3>
              <p>Group tasks into projects and add tags to filter and manage work efficiently.</p>
            </div>
          </div>
        </div>
      </section>

      <section className="taskly-glance alt">
        <div className="content-container">
          <div className="media">
            <img src="/assets/images/Nerd-pana.png" alt="How Docket Works" />
          </div>
          <div className="text-content">
            <h2 className="section-heading">Docket at a Glance</h2>
            <p className="section-description">
              See how Docket helps you start productive mornings, focus through the day, and reflect
              every evening — all from one powerful interface.
            </p>
            <ul className="workflow-list">
              <li>
                <HiOutlineSun className="wf-icon" /> Begin with a calm morning planner
              </li>
              <li>
                <HiOutlinePencilSquare className="wf-icon" /> Add tasks with priorities, deadlines,
                and tags
              </li>
              <li>
                <HiOutlineBellAlert className="wf-icon" /> Stay notified — never miss a task
              </li>
              <li>
                <HiOutlineChartBar className="wf-icon" /> End your day with visual productivity
                insights
              </li>
            </ul>
            <p className="attribution">
              <a href="https://storyset.com/work" target="_blank" rel="noopener noreferrer">
                Work illustrations by Storyset
              </a>
            </p>
          </div>
        </div>
      </section>

      <section className="mockup-showcase">
        <div className="container">
          <h2 className="mockup-heading">Take a Closer Look at Docket</h2>
          <div className="mockup-tabs">
            <button
              type="button"
              className={`tab-btn ${activeMockup === "dashboard" ? "active" : ""}`}
              onClick={() => setActiveMockup("dashboard")}
            >
              Dashboard
            </button>
            <button
              type="button"
              className={`tab-btn ${activeMockup === "inbox" ? "active" : ""}`}
              onClick={() => setActiveMockup("inbox")}
            >
              Inbox
            </button>
          </div>
          <div className="mockup-frame">
            {activeMockup === "dashboard" ? (
              <img
                src="/assets/images/apple-macbookpro16-mockup/dashboard-front.png"
                alt="Dashboard View"
              />
            ) : (
              <img
                src="/assets/images/apple-macbookpro16-mockup/inbox-front.png"
                alt="Inbox View"
              />
            )}
          </div>
        </div>
      </section>

      <section className="pricing-nah" id="pricing">
        <div className="container">
          <h2 className="big-heading">
            Pricing? <span className="free-text">Nah!</span>
          </h2>
          <p className="pricing-subtext">
            Docket gives you the tools to stay on top of everything — no premium tiers, no
            surprises.
          </p>

          <ul className="pricing-features">
            <li>
              <span className="check-dot">
                <HiOutlineCheck size={15} />
              </span>
              Unlimited Tasks, Boards &amp; Lists
            </li>
            <li>
              <span className="check-dot">
                <HiOutlineCheck size={15} />
              </span>
              Smart Reminders &amp; Recurring Tasks
            </li>
            <li>
              <span className="check-dot">
                <HiOutlineCheck size={15} />
              </span>
              Real-Time Collaboration with Teams
            </li>
            <li>
              <span className="check-dot">
                <HiOutlineCheck size={15} />
              </span>
              Attachments, Comments &amp; Activity Log
            </li>
            <li>
              <span className="check-dot">
                <HiOutlineCheck size={15} />
              </span>
              Calendar &amp; Timeline Views
            </li>
            <li>
              <span className="check-dot">
                <HiOutlineCheck size={15} />
              </span>
              Full Analytics Dashboard
            </li>
          </ul>

          <p className="final-note">All yours. Forever free. No credit card required.</p>
        </div>
      </section>

      <section className="testimonials" id="testimonials">
        <h2 className="section-title">What our users say</h2>
        <p className="testimonial-subtext">
          Real stories from people using Docket every day to stay productive and organized.
        </p>

        <div className="testimonial-carousel">
          <div className="fade fade-left" />
          <div className="fade fade-right" />
          <div className="testimonial-track">
            {[...TESTIMONIALS, ...TESTIMONIALS].map((t, idx) => (
              <div className="testimonial-card" key={`${t.name}-${idx}`}>
                <p className="quote">❝ {t.text} ❞</p>
                <p className="author">
                  – <strong>{t.name}</strong>
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <footer className="site-footer" id="contact">
        <div className="footer-container">
          <div className="footer-branding">
            <TasklyLogo className="mb-2.5 text-[#0f172a] dark:text-[#0f172a]" />
            <p className="footer-description">
              Docket helps you organize, prioritize, and conquer your day — one task at a time.
            </p>
          </div>
          <div className="footer-links">
            <div>
              <h4>Company</h4>
              <ul>
                <li>
                  <a href="#features">About</a>
                </li>
                <li>
                  <a href="#pricing">Pricing</a>
                </li>
                <li>
                  <a href="#testimonials">Testimonials</a>
                </li>
              </ul>
            </div>
            <div>
              <h4>Support</h4>
              <ul>
                <li>
                  <a href="#contact">Contact</a>
                </li>
                <li>
                  <Link to="/app">Workspace</Link>
                </li>
                <li>
                  <a href="https://github.com/NIKHILGONUGUNTA-STACK/Taskly/issues">Report a Bug</a>
                </li>
              </ul>
            </div>
            <div>
              <h4>Legal</h4>
              <ul>
                <li>
                  <a href="#">Privacy Policy</a>
                </li>
                <li>
                  <a href="#">Terms of Service</a>
                </li>
              </ul>
            </div>
          </div>
        </div>

        <div className="footer-bottom">
          <p>&copy; {new Date().getFullYear()} Docket. All rights reserved.</p>
        </div>
      </footer>
    </div>
  );
}
