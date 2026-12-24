class Report
  def render
    lines = []
    lines << "Header"
    lines << "=" * 20
    lines.concat(rows)
    lines.join("\n")
  end
end
