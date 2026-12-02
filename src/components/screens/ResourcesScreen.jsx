import React, { useState, useEffect } from 'react';
import { BookOpen, ExternalLink } from 'lucide-react';
import NodeLayout from '../layout/NodeLayout';

export default function ResourcesScreen({ node, onComplete, onBack }) {
  const [activeSection, setActiveSection] = useState('concept-overview');

  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            setActiveSection(entry.target.id);
          }
        });
      },
      { 
        root: document.getElementById('scroll-container'),
        rootMargin: '-10% 0px -70% 0px' 
      }
    );

    const sections = document.querySelectorAll('.docs-section');
    sections.forEach((section) => observer.observe(section));

    return () => {
      sections.forEach((section) => observer.unobserve(section));
    };
  }, []);

  const scrollToSection = (id) => {
    const element = document.getElementById(id);
    if (element) {
      element.scrollIntoView({ behavior: 'smooth' });
    }
  };

  const navItems = [
    { id: 'concept-overview', label: 'Concept Overview' },
    { id: 'key-terms', label: 'Key Terms' },
    { id: 'code-example', label: 'Code Example' },
    { id: 'further-reading', label: 'Further Reading' },
  ];

  return (
    <NodeLayout
      onBack={onBack}
      title="Django Signals"
      description="Django signals allow decoupled applications to get notified when actions occur elsewhere in the framework. In a nutshell, signals allow certain senders to notify a set of receivers that some action has taken place."
      tocItems={navItems}
      activeSection={activeSection}
      onSectionClick={scrollToSection}
      onComplete={onComplete}
      completeText="I Understand, Continue"
      completeIcon={BookOpen}
    >
      <div id="concept-overview" className="docs-section pt-1">
        {/* Intentionally left blank or add more content if needed. The header is handled by NodeLayout. */}
      </div>

      <div id="key-terms" className="docs-section mb-12">
        <h2 className="text-[24px] font-semibold text-white mb-4 tracking-tight">Key Terms</h2>
        <div className="border-l-2 border-[#2a3136] pl-5">
          <h4 className="text-[16px] font-semibold text-white mb-1">Signal</h4>
          <p className="text-[15px] text-[#88929b]">An object that sends out notifications. Django provides several built-in signals like <code className="bg-[#1b2024] border border-[#2a3136] rounded px-1.5 py-0.5 font-mono text-[13px] text-[#dee3e9]">post_save</code> or <code className="bg-[#1b2024] border border-[#2a3136] rounded px-1.5 py-0.5 font-mono text-[13px] text-[#dee3e9]">pre_delete</code>.</p>
        </div>
      </div>

      <div id="code-example" className="docs-section mb-12">
        <h2 className="text-[24px] font-semibold text-white mb-4 tracking-tight">Code Example</h2>
        <div className="bg-[#111518] border border-[#2a3136] rounded-md overflow-hidden font-mono text-sm shadow-sm">
          <div className="p-4 overflow-x-auto text-[#dee3e9] leading-relaxed">
            <pre><code>{`from django.db.models.signals import post_save
from django.dispatch import receiver
from .models import User, Profile

@receiver(post_save, sender=User)
def create_user_profile(sender, instance, created, **kwargs):
    if created:
        Profile.objects.create(user=instance)`}</code></pre>
          </div>
        </div>
      </div>

      <div id="further-reading" className="docs-section">
        <h2 className="text-[24px] font-semibold text-white mb-4 tracking-tight">Further Reading</h2>
        <a href="#" className="flex items-center gap-2 text-[#0ea5e9] hover:underline text-[15px]">
          <span>Official Django Signals Documentation</span>
          <ExternalLink size={16} />
        </a>
      </div>
    </NodeLayout>
  );
}
