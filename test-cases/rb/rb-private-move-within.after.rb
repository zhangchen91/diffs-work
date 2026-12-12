class Account
  def balance
    @balance
  end

  private

  def audit
    log(:audit)
  end

  def secret
    42
  end

  def reset
    @balance = 0
  end
end
