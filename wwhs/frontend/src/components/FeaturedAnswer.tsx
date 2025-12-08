import './FeaturedAnswer.css'

interface AnswerBoxProps {
  answer: string
}

export default function AnswerBox({ answer }: AnswerBoxProps) {
  return (
    <article className="answer-box">
      <div className="answer-frame">
        <div className="answer-header">
          <div className="answer-badge">AI Answer</div>
        </div>
        <blockquote className="answer-text">
          {answer}
        </blockquote>
      </div>
    </article>
  )
}
