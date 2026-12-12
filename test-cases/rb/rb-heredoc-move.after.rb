class Repo
  def count
    1
  end

  def name
    "repo"
  end

  def query
    sql = <<~SQL
      SELECT *
      FROM users
      WHERE active
    SQL
    run(sql)
  end
end
