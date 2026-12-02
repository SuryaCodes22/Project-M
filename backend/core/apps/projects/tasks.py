import asyncio
from celery import shared_task
from .models import RepoAnalysis
from apps.projects.analyzer.core.url_parser import parse_github_url
from apps.projects.analyzer.pipeline.orchestrator import run_full_pipeline

@shared_task
def analyze_github_repo(analysis_id, repo_url, learner_context=None):
    try:
        # Fetch the record
        analysis = RepoAnalysis.objects.get(id=analysis_id)
        
        # Mark as processing
        analysis.status = 'PROCESSING'
        analysis.save(update_fields=['status'])

        # Parse the URL
        owner, repo = parse_github_url(repo_url)

        # Run the async pipeline in the synchronous Celery worker
        loop = asyncio.get_event_loop()
        result = loop.run_until_complete(run_full_pipeline(owner, repo))

        # Convert Pydantic model to dict for JSONField
        analysis.result = result.model_dump(mode='json')
        analysis.status = 'COMPLETED'
            
    except Exception as e:
        if 'analysis' in locals():
            analysis.status = 'FAILED'
            analysis.error_message = str(e)
            
    finally:
        if 'analysis' in locals():
            analysis.save(update_fields=['status', 'result', 'error_message'])

import urllib.request
import zipfile
import shutil
import os
from pathlib import Path
from tempfile import NamedTemporaryFile
from .models import UserProject

@shared_task
def fetch_github_repository_task(user_project_id, github_url):
    try:
        user_project = UserProject.objects.get(id=user_project_id)
        owner, repo = parse_github_url(github_url)
        
        # Determine secure path
        target_dir = Path.home() / '.project-m' / 'repositories' / str(user_project_id)
        if target_dir.exists():
            shutil.rmtree(target_dir)
        target_dir.mkdir(parents=True, exist_ok=True)
        
        # Download ZIP
        api_url = f"https://api.github.com/repos/{owner}/{repo}/zipball/HEAD"
        req = urllib.request.Request(api_url, headers={'User-Agent': 'Project-M'})
        
        with NamedTemporaryFile(delete=False, suffix='.zip') as tmp:
            with urllib.request.urlopen(req) as response:
                shutil.copyfileobj(response, tmp)
            tmp_path = tmp.name
        
        # Extract and strip top-level folder
        with zipfile.ZipFile(tmp_path, 'r') as z:
            members = z.namelist()
            if members:
                top_level = members[0].split('/')[0] + '/'
                for member in members:
                    if member == top_level:
                        continue
                    
                    # Remove top_level from path
                    relative_path = member[len(top_level):]
                    if not relative_path:
                        continue
                        
                    target_path = target_dir / relative_path
                    if member.endswith('/'):
                        target_path.mkdir(parents=True, exist_ok=True)
                    else:
                        target_path.parent.mkdir(parents=True, exist_ok=True)
                        with z.open(member) as source, open(target_path, 'wb') as target:
                            shutil.copyfileobj(source, target)
                            
        # Clean up zip
        os.unlink(tmp_path)
        
        # Update DB
        user_project.local_path = str(target_dir)
        user_project.save(update_fields=['local_path'])
        
    except Exception as e:
        print(f"Failed to fetch repository {github_url}: {e}")


