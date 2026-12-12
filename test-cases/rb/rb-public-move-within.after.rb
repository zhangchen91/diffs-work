class Account
  def total
    balance + 1
  end

  def balance
    @balance
  end

  def owner
    @owner
  end

  private

  def secret
    42
  end
end
