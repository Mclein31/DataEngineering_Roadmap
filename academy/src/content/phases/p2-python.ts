import type { Phase } from '../types';
import { m1Fundamentals } from './p2/m1-fundamentals';
import { m2RobustPrograms } from './p2/m2-robust-programs';
import { m3FormatsApis } from './p2/m3-formats-apis';
import { m4DataManipulation } from './p2/m4-data-manipulation';
import { m5TestingMaintainable } from './p2/m5-testing-maintainable';
import { p2Exam } from './p2/exam';
import { augmentFollowup, augmentFormatsApis, augmentTesting } from './p2/augment';

const phase: Phase = {
  id: 'p2-python',
  number: 2,
  title: 'Python Programming for Data Engineering',
  tagline: 'From first variables to robust extractors: the Python a data engineer writes every day.',
  description:
    'Learn Python the way a data team uses it: clean messy records, model data with dataclasses, handle files and errors safely, read CSV and JSON, tame time zones, and pull data from paginated, rate-limited APIs with retries. Every lesson follows the Kestrel Goods e-commerce data team, and every exercise runs real Python in your browser.',
  objectives: [
    'Write correct, readable Python with the right data structures',
    'Build robust programs with dataclasses, custom exceptions, pathlib and virtual environments',
    'Ingest CSV, JSON and HTTP API data reliably, including pagination, retries, streaming and bounded asyncio fetching',
    'Validate records with hand-written checks and Pydantic v2, and quarantine rejects with reasons',
    'Transform data with NumPy and pandas, try Polars and DuckDB in the browser, and know when to reach for them',
    'Test, debug, log and structure small ETL scripts so a teammate can maintain them',
  ],
  prerequisites: ['p1-foundations', 'Comfortable using a terminal and a text editor'],
  estimatedHours: 50,
  modules: [
    augmentFollowup(m1Fundamentals),
    augmentFollowup(m2RobustPrograms),
    augmentFormatsApis(m3FormatsApis),
    augmentFollowup(m4DataManipulation),
    augmentTesting(m5TestingMaintainable),
  ],
  exam: p2Exam,
  requiredProjects: ['csv-cleaner', 'json-processing', 'api-extraction'],
};

export default phase;
