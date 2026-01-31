# AI Agents Definition

## Kernel Controller (System Agent)
- **Role**: Orchestrates the flow between cronjob signals and specific modules.
- **Context**: Responsible for receiving URL parameters, validating them, and delegating tasks to specific agents.

## Analyst Agent (Visual & Intelligence Agent)
- **Role**: Analyzes screenshots and textual data to determine market sentiment or news relevance.
- **Context**: Triggered by `screenshot` or `analyze` signals. Uses multimodal AI to interpret visual data from Finviz or other sources.

## News Scout Agent (Data Retrieval Agent)
- **Role**: Monitors Discord channels and thread APIs for the latest news.
- **Context**: Triggered by `discord` signal. Filters messages to find significant financial or technical updates.

## Dispatcher Agent (Database & UI Agent)
- **Role**: Formats analysis results and pushes them to Firebase and the real-time blog stream.
- **Context**: Final stage of every process. Ensures data is structured for the CRT Terminal display.
