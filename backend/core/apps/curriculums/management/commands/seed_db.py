import uuid
from django.core.management.base import BaseCommand
from apps.projects.models import VerifiedProject
from apps.curriculums.models import Curriculum, CurriculumNode

class Command(BaseCommand):
    help = 'Seeds the database with standard Project-M templates and curriculums'

    def handle(self, *args, **kwargs):
        self.stdout.write("Clearing existing templates...")
        VerifiedProject.objects.all().delete()
        Curriculum.objects.filter(is_public=True).delete()

        self.stdout.write("Seeding data...")

        templates_data = [
            {
                "title": "React E-Commerce Frontend",
                "description": "Build a modern shopping cart experience with React, Redux, and Tailwind CSS.",
                "targetSkill": "React",
                "difficulty": "INTERMEDIATE",
            },
            {
                "title": "Django REST API Core",
                "description": "Create a robust backend API handling authentication, models, and database migrations.",
                "targetSkill": "Django",
                "difficulty": "BEGINNER",
            },
            {
                "title": "Rust High-Performance CLI",
                "description": "Learn systems programming by building a lightning-fast command line tool.",
                "targetSkill": "Rust",
                "difficulty": "ADVANCED",
            },
            {
                "title": "Next.js Full-Stack Dashboard",
                "description": "Master server components and API routes with a comprehensive admin dashboard.",
                "targetSkill": "Next.js",
                "difficulty": "INTERMEDIATE",
            },
            {
                "title": "Go Microservice Architecture",
                "description": "Design and deploy scalable microservices communicating via gRPC.",
                "targetSkill": "Go",
                "difficulty": "ADVANCED",
            },
            {
                "title": "Vue.js Kanban Board",
                "description": "Build a drag-and-drop task management tool using Vue 3 and Pinia.",
                "targetSkill": "Vue.js",
                "difficulty": "BEGINNER",
            },
            {
                "title": "Full-Stack E-Commerce Platform with Stripe, Next.js, and PostgreSQL Serverless Architecture",
                "description": "An advanced test project for rendering incredibly long titles spanning multiple lines.",
                "targetSkill": "Next.js",
                "difficulty": "ADVANCED",
            }
        ]

        for item in templates_data:
            project = VerifiedProject.objects.create(
                title=item["title"],
                description=item["description"]
            )

            curriculum = Curriculum.objects.create(
                verified_project=project,
                title=item["title"] + " Curriculum",
                description=item["description"],
                learning_target=item["targetSkill"],
                difficulty=item["difficulty"],
                is_public=True
            )

            # Create default nodes for the curriculum
            CurriculumNode.objects.create(
                curriculum=curriculum,
                order_index=1,
                title="Setup Environment",
                node_type="SETUP",
                content_payload={"description": "Install dependencies and configure local environment."}
            )
            CurriculumNode.objects.create(
                curriculum=curriculum,
                order_index=2,
                title="Product Walkthrough",
                node_type="CODING", # Using CODING since FAMILIARIZATION is not in schema choices
                content_payload={"description": "Familiarize yourself with the core architecture."}
            )
            CurriculumNode.objects.create(
                curriculum=curriculum,
                order_index=3,
                title="Build the Core feature",
                node_type="CODING",
                content_payload={"description": "Write the business logic.", "fileContext": "main.py"}
            )
            CurriculumNode.objects.create(
                curriculum=curriculum,
                order_index=4,
                title="Fault Injection: Break the DB",
                node_type="FAULT_INJECTION",
                content_payload={"description": "Simulate a database failure."}
            )
            CurriculumNode.objects.create(
                curriculum=curriculum,
                order_index=5,
                title="Review Resources",
                node_type="RESOURCES",
                content_payload={"description": "Read documentation and external links."}
            )

        self.stdout.write(self.style.SUCCESS("Database seeded successfully with preloaded templates!"))
