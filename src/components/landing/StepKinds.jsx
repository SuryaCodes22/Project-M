import { Check } from 'lucide-react';
import { Frame } from './StoryVisuals';
import { StackedCards } from './scroll';

// The kinds of steps a course is made of, as a deck of cards: each one slides up over
// the last while you scroll (large screens), or a simple list of cards elsewhere.
const KINDS = [
  { name: 'Setup', line: 'Get the project running on your own machine.', why: 'Before you read a line, you see the app working. That makes every later step concrete.', Preview: SetupPreview },
  { name: 'Tour', line: 'Walk through the files and see how they fit together.', why: 'A guided walk through the folders, in an order that makes sense, so the project stops feeling like a maze.', Preview: TourPreview },
  { name: 'Lesson', line: 'Learn one idea from the code, then answer a quick question.', why: 'Ideas come straight from this project’s code, one at a time, with a question to check it stuck.', Preview: LessonPreview },
  { name: 'Build', line: 'Rewrite a real function from an outline.', why: 'You get the shape of a real function and write the body yourself. Checks tell you when it’s right.', Preview: BuildPreview },
  { name: 'Break & fix', line: 'We slip a bug into your copy. You find it and fix it.', why: 'Run it, read the error, track the bug down. The same thing you’ll do on a real team.', Preview: BreakPreview },
  { name: 'Review', line: 'Read finished code the way a senior engineer would.', why: 'Slow, careful reading. You answer the questions a good reviewer would ask about the code.', Preview: ReviewPreview },
  { name: 'Wrap-up', line: 'Look back at what you built and what to try next.', why: 'A summary of everything you made, and ideas for where to take it from here.', Preview: WrapPreview },
];

export default function StepKinds() {
  return (
    <section id="steps" aria-labelledby="steps-title" className="py-28 md:py-36 scroll-mt-20">
      <div className="px-5 sm:px-8 max-w-[1200px] mx-auto mb-14 md:mb-20">
        <div className="max-w-[640px]">
          <h2 id="steps-title" className="text-[32px] md:text-[44px] leading-[1.08] font-semibold tracking-tight text-white">
            Seven kinds of steps. One real project.
          </h2>
          <p className="mt-5 text-[17px] leading-relaxed text-[#9aa5af]">
            Reading about code and writing code are different skills. Each course mixes both, so you understand the project and can also build it.
          </p>
        </div>
      </div>

      <StackedCards offset={14} gap="lg:gap-[22vh]">
        {KINDS.map((k, i) => (
          <article key={k.name} aria-label={k.name} className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center p-7 sm:p-10 lg:p-12">
            <div className="lg:col-span-5">
              <div className="flex items-center gap-3 text-[13px] font-medium text-[#5b6670] tabular-nums">
                <span className="w-8 h-8 rounded-full border border-[#0ea5e9]/30 bg-[#0ea5e9]/[0.07] text-[#38bdf8] flex items-center justify-center text-[13px] font-semibold">{i + 1}</span>
                of {KINDS.length}
              </div>
              <h3 className="mt-6 text-[30px] md:text-[36px] leading-[1.1] font-semibold tracking-tight text-white">{k.name}</h3>
              <p className="mt-3 text-[17px] text-[#dee3e9]">{k.line}</p>
              <p className="mt-4 text-[15.5px] leading-relaxed text-[#88929b] max-w-[42ch]">{k.why}</p>
            </div>
            <div className="lg:col-span-7">
              <k.Preview />
            </div>
          </article>
        ))}
      </StackedCards>
    </section>
  );
}

function Bar({ left, right, tone = 'text-[#0ea5e9]' }) {
  return (
    <div className="flex items-center justify-between px-5 h-11 border-b border-[#1b2024]">
      <span className="font-mono text-[12px] text-[#88929b]">{left}</span>
      <span className={`text-[12px] font-semibold ${tone}`}>{right}</span>
    </div>
  );
}

function Code({ lines }) {
  return (
    <div className="p-5 font-mono text-[12.5px] leading-[1.9] overflow-x-auto">
      {lines.map(([text, tone = 'text-[#c4ccd4]', mark], i) => (
        <div key={i} className={`flex gap-4 -mx-5 px-5 ${mark === 'bad' ? 'bg-[#f87171]/[0.08]' : mark === 'note' ? 'bg-[#0ea5e9]/[0.06]' : ''}`}>
          <span className="w-5 text-right text-[#3e4850] select-none flex-shrink-0">{i + 1}</span>
          {mark === 'blank'
            ? <span className="flex-1 my-[5px] ml-[4ch] rounded bg-[#0ea5e9]/[0.07] border border-dashed border-[#0ea5e9]/30" />
            : <span className={`whitespace-pre ${tone}`}>{text}</span>}
        </div>
      ))}
    </div>
  );
}

const MUTED = 'text-[#5b6670]';

function SetupPreview() {
  return (
    <Frame>
      <Bar left="Terminal" right="Setup" />
      <Code lines={[
        ['$ python -m venv .venv'],
        ['$ pip install -e .'],
        ['$ flask --app flaskr init-db'],
        ['Initialized the database.', MUTED],
        ['$ flask --app flaskr run --debug'],
        [' * Running on http://127.0.0.1:5000', 'text-[#34d399]'],
      ]} />
    </Frame>
  );
}

function TourPreview() {
  const stops = [
    ['__init__.py', 'Starts here. Builds the app and plugs in the rest.'],
    ['db.py', 'Used by every page that reads or saves data.'],
    ['auth.py', 'Decides who is logged in.'],
    ['blog.py', 'The pages people actually see. Needs auth.py and db.py.'],
  ];
  return (
    <Frame>
      <Bar left="flaskr/" right="Tour" />
      <ol className="p-5">
        {stops.map(([f, t], i) => (
          <li key={f} className="relative flex gap-4 pb-5 last:pb-0">
            {i < stops.length - 1 && <span className="absolute left-[11px] top-7 bottom-0 w-px bg-[#2a3136]" />}
            <span className="w-[23px] h-[23px] rounded-full border border-[#2a3136] bg-[#0a0f13] text-[11px] text-[#88929b] flex items-center justify-center flex-shrink-0 tabular-nums">{i + 1}</span>
            <div>
              <div className="font-mono text-[13px] text-[#dee3e9]">{f}</div>
              <div className="text-[13.5px] text-[#88929b] mt-0.5">{t}</div>
            </div>
          </li>
        ))}
      </ol>
    </Frame>
  );
}

function LessonPreview() {
  return (
    <Frame>
      <Bar left="The app factory" right="Lesson" />
      <div className="p-6">
        <p className="text-[14.5px] leading-relaxed text-[#c4ccd4]">
          Instead of making the app when the file loads, Flaskr builds it inside a function. That way the tests can make a fresh app with their own settings.
        </p>
        <div className="mt-5 rounded-xl border border-[#1b2024] p-4">
          <div className="text-[13.5px] font-semibold text-white">Why do the tests call create_app() themselves?</div>
          <div className="mt-3 flex flex-col gap-2 text-[13.5px]">
            <span className="px-3.5 py-2.5 rounded-lg border border-[#1b2024] text-[#88929b]">To make the app start faster</span>
            <span className="px-3.5 py-2.5 rounded-lg border border-[#34d399]/40 bg-[#34d399]/[0.06] text-[#dee3e9] flex items-center justify-between">
              So each test gets its own app and database <Check size={15} className="text-[#34d399]" strokeWidth={3} />
            </span>
            <span className="px-3.5 py-2.5 rounded-lg border border-[#1b2024] text-[#88929b]">Because Flask requires it</span>
          </div>
        </div>
      </div>
    </Frame>
  );
}

function BuildPreview() {
  return (
    <Frame>
      <Bar left="flaskr/auth.py" right="Build" />
      <Code lines={[
        ['def load_logged_in_user():'],
        ['    # read the user id saved in the session', MUTED],
        ['', '', 'blank'],
        ['    # no id? nobody is logged in', MUTED],
        ['', '', 'blank'],
        ['    # otherwise look the user up in the database', MUTED],
        ['', '', 'blank'],
      ]} />
      <div className="border-t border-[#1b2024] px-5 py-3.5 text-[13px] text-[#88929b]">
        Hints open one at a time, from a nudge to the full idea. The answer is never just handed over.
      </div>
    </Frame>
  );
}

function BreakPreview() {
  return (
    <Frame>
      <Bar left="flaskr/auth.py" right="Break & fix" tone="text-[#f87171]" />
      <Code lines={[
        ['user = db.execute('],
        ["    'SELECT * FROM user WHERE username = ?', (username,)"],
        [').fetchone()'],
        ['if user is None:'],
        ["    error = 'Incorrect username.'"],
        ['elif not check_password_hash(password, user["password"]):', 'text-[#fca5a5]', 'bad'],
        ["    error = 'Incorrect password.'"],
      ]} />
      <div className="border-t border-[#1b2024] px-5 py-3.5 font-mono text-[12px] text-[#f87171]">
        FAILED tests/test_auth.py::test_login
      </div>
    </Frame>
  );
}

function ReviewPreview() {
  return (
    <Frame>
      <Bar left="flaskr/blog.py" right="Review" />
      <Code lines={[
        ['def get_post(id, check_author=True):'],
        ['    post = get_db().execute(...).fetchone()'],
        ['    if post is None:'],
        ['        abort(404)'],
        ["    if check_author and post['author_id'] != g.user['id']:", 'text-[#c4ccd4]', 'note'],
        ['        abort(403)'],
        ['    return post'],
      ]} />
      <div className="border-t border-[#1b2024] px-5 py-4 flex gap-3">
        <span className="w-1 rounded-full bg-[#0ea5e9]" />
        <p className="text-[13.5px] leading-relaxed text-[#c4ccd4]">
          Line 5: why does this check live here and not in each view? What would go wrong if one view forgot it?
        </p>
      </div>
    </Frame>
  );
}

function WrapPreview() {
  const done = ['An app factory with settings for tests', 'Register, log in and log out', 'A blog with create, edit and delete', 'Tests that keep it working'];
  return (
    <Frame>
      <Bar left="Build Flaskr, a Flask blog" right="Wrap-up" />
      <div className="p-6">
        <div className="text-[13px] text-[#88929b] mb-3">What you built</div>
        <ul className="flex flex-col gap-3">
          {done.map((d) => (
            <li key={d} className="flex items-center gap-3 text-[14.5px] text-[#dee3e9]">
              <span className="w-5 h-5 rounded-full bg-[#0ea5e9]/15 text-[#0ea5e9] flex items-center justify-center"><Check size={12} strokeWidth={3} /></span>
              {d}
            </li>
          ))}
        </ul>
        <div className="mt-6 pt-5 border-t border-[#1b2024] text-[13.5px] text-[#88929b]">
          Next: try the same course at Intermediate, or pick a bigger project.
        </div>
      </div>
    </Frame>
  );
}
